package lobby

import (
	"encoding/base64"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

func memo(bytes int) string {
	return base64.StdEncoding.EncodeToString([]byte(strings.Repeat("\x5a", bytes)))
}

func (c *tester) speak(audio string) { c.send(`{"type":"voice","audio":"` + audio + `"}`) }

// nudge: Wer danach das Emote sieht, hätte ein früheres Memo schon bekommen müssen. Memos haben eine eigene
// Schlange, deshalb vorher kurz warten.
func (c *tester) nudge(h *Hub, name string) {
	time.Sleep(50 * time.Millisecond)
	h.mu.Lock()
	h.names[nameKey(name)].emoted = time.Time{}
	h.mu.Unlock()
	c.send(`{"type":"emote","emote":"prost"}`)
}

func (h *Hub) rested(name string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.names[nameKey(name)].spoke = time.Time{}
}

func TestVoice(t *testing.T) {
	h, url := setup(t)
	h.Scale = 1 // die Partie soll nicht vorher enden
	a, b, w, x := dial(t, url, "Jaris"), dial(t, url, "Mia"), dial(t, url, "Tom"), dial(t, url, "Eva")
	a.send(`{"type":"host","max":3,"mode":"durak"}`)
	a.until("Raum", a.seats(1))
	a.speak(memo(voiceMin)) // noch in der Lobby
	a.wantErr(errNotNow)
	b.send(`{"type":"join","name":"Jaris"}`)
	b.until("drin", b.seats(2))
	x.send(`{"type":"join","name":"Jaris"}`)
	x.until("drin", x.seats(3))
	a.send(`{"type":"start"}`)
	for _, c := range []*tester{a, b, x} {
		c.until("Tisch", func() bool { return c.view != nil })
	}
	w.send(`{"type":"watch","name":"Jaris"}`)
	w.until("Tisch", func() bool { return w.view != nil })

	// Zuschauer hören zu, dürfen aber nicht sprechen
	w.speak(memo(voiceMin))
	w.wantErr(errNotNow)

	// Das längste erlaubte Memo kommt bei allen anderen an. Eva hat die App gerade nicht offen.
	x.send(`{"type":"away","on":true}`)
	x.send(`{"type":"emote","emote":"quatsch"}`) // Antwort abwarten, dann gilt away
	x.wantErr(errNotNow)
	b.speak(memo(voiceMax))
	want := []string{fmt.Sprint(1, "Mia", base64.StdEncoding.EncodedLen(voiceMax))}
	for _, c := range []*tester{a, w} {
		c.until("Memo", func() bool { return len(c.voices) > 0 })
	}
	b.speak(memo(voiceMin)) // zu schnell: fällt still weg
	b.nudge(h, "Mia")
	for _, c := range []*tester{a, b, w, x} {
		c.until("Emote", func() bool { return len(c.emotes) == 1 })
	}
	if !slices.Equal(a.voices, want) || !slices.Equal(w.voices, want) {
		t.Errorf("Memos %v und %v, erwartet %v", a.voices, w.voices, want)
	}
	if len(b.voices)+len(x.voices)+len(b.errs) != 0 || len(x.errs) != 1 {
		t.Errorf("Sprecher %v %v, Abwesende %v %v", b.voices, b.errs, x.voices, x.errs)
	}

	// Danach geht es wieder, Ungültiges ist ein Fehler
	h.rested("Mia")
	b.speak("quatsch")
	b.wantErr(errNotNow)
	h.rested("Mia")
	b.speak(memo(voiceMin))
	a.until("zweites Memo", func() bool { return len(a.voices) == 2 })
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.names["mia"].conn == nil {
		t.Error("Verbindung nach großem Memo weg")
	}
}

func TestValidVoice(t *testing.T) {
	good := memo(voiceMin)
	for audio, want := range map[string]bool{
		good: true, memo(voiceMax): true,
		"": false, memo(voiceMin - 1): false, memo(voiceMax + 1): false,
		good[:len(good)-1]: false, "?" + good[1:]: false, good[:8] + "\n" + good[8:]: false, good[:4] + "\r\n\r\n" + good[4:]: false,
	} {
		if validVoice(audio) != want {
			t.Errorf("%d Zeichen: gültig %v, erwartet %v", len(audio), !want, want)
		}
	}
}

// Vor dem hello bleibt die Grenze klein, sonst könnte jeder ohne Namen große Nachrichten schicken.
func TestReadLimitBeforeHello(t *testing.T) {
	_, url := setup(t)
	open := func() *tester {
		ws, _, err := websocket.Dial(t.Context(), url, nil)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { ws.CloseNow() })
		return &tester{t: t, ws: ws}
	}
	a := open()
	a.speak(memo(voiceMax))
	if a.next() {
		t.Error("große Nachricht vor dem hello angenommen")
	}
	b := open()
	b.send(`{"type":"hello","name":"<x>","token":"token-token-token-Mia"}`) // abgelehnt, also immer noch klein
	b.wantErr(errHello)
	b.speak(memo(voiceMax))
	if b.next() {
		t.Error("große Nachricht nach abgelehntem hello angenommen")
	}
	c := dial(t, url, "Mia")
	c.speak(memo(voiceMax)) // passt durch, ist ohne Tisch aber nicht erlaubt
	c.wantErr(errNotNow)
	c.speak(memo(voiceMax + 1000))
	if c.next() {
		t.Error("zu große Nachricht angenommen")
	}
}

// Wer nicht hinterherkommt, verpasst Memos, bleibt aber verbunden.
func TestSlowClientSkipsVoice(t *testing.T) {
	stopped := false
	c := &client{out: make(chan []byte, 1), voice: make(chan []byte, voiceQueue), stop: func() { stopped = true }}
	for range voiceQueue + 5 {
		c.sendVoice([]byte("x"))
	}
	if stopped || len(c.voice) != voiceQueue || len(c.out) != 0 {
		t.Errorf("getrennt %v, wartend %d, andere %d", stopped, len(c.voice), len(c.out))
	}
}
