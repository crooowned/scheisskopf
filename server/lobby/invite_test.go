package lobby

import (
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCodes(t *testing.T) {
	h, seen := NewHub(), map[string]bool{}
	for range 300 {
		r := &room{code: h.newCode()}
		if !validCode.MatchString(r.code) || seen[r.code] || h.byCode(r.code) != nil {
			t.Fatalf("Code %q ungültig oder doppelt", r.code)
		}
		seen[r.code] = true
		h.rooms = append(h.rooms, r)
		if h.byCode(cleanCode(" "+strings.ToLower(r.code)+"/")) != r {
			t.Fatalf("Code %q führt nicht zum Raum", r.code)
		}
	}
	if strings.ContainsAny(codeAlphabet, "01OIL") || len(codeAlphabet) != 31 {
		t.Error("verwechselbare Zeichen im Alphabet")
	}
}

func TestJoinByCode(t *testing.T) {
	_, url := setup(t)
	a := dial(t, url, "Jaris")
	a.send(`{"type":"host","max":2,"mode":"durak"}`)
	a.until("Raum", a.seats(1))
	code := a.room.Code
	b := dial(t, url, "Mia")
	b.send(`{"type":"join","code":"AAAA"}`)
	b.wantErr(errGone)
	b.send(`{"type":"join","code":"` + strings.ToLower(code) + `"}`)
	b.until("Platz in der Lobby", func() bool { return b.room != nil && b.room.Me == 1 && b.room.Code == code })
	b.send(`{"type":"join","code":"` + code + `"}`)
	b.wantErr(errInRoom)

	// Voll: zuschauen, und dabei bleibt es bei weiteren Versuchen
	c := dial(t, url, "Tom")
	c.send(`{"type":"join","code":"` + code + `"}`)
	c.until("schaut zu", func() bool { return c.room != nil && c.room.Me == -1 && slices.Equal(c.room.Watchers, []string{"Tom"}) })
	c.send(`{"type":"join","code":"` + code + `"}`)
	c.wantErr(errInRoom)

	// Läuft schon: zuschauen, aber der eigene Platz ist noch da
	a.send(`{"type":"start"}`)
	b.until("Karten", func() bool { return b.view != nil })
	d := dial(t, url, "Eva")
	d.send(`{"type":"join","code":"` + code + `"}`)
	d.until("Tisch", func() bool { return d.view != nil && d.view.Me == -1 })
	b.send(`{"type":"leave"}`)
	b.until("draußen", func() bool { return b.room == nil })
	b.send(`{"type":"join","code":"` + code + `"}`)
	b.until("wieder da", func() bool { return b.room != nil && b.room.Me == 1 })

	// Mit dem Tisch verfällt der Code
	for _, x := range []*tester{a, b} {
		x.send(`{"type":"leave"}`)
		x.until("draußen", func() bool { return x.room == nil })
	}
	a.send(`{"type":"join","code":"` + code + `"}`)
	a.wantErr(errGone)
}

// Wer den Link verschickt, wechselt dafür die App und verliert am Handy die Verbindung.
func TestLobbyWaitsForHost(t *testing.T) {
	h, url := setup(t)
	h.Linger = 700 * time.Millisecond
	a := dial(t, url, "Jaris")
	a.send(`{"type":"host","max":3}`)
	a.until("Raum", a.seats(1))
	code := a.room.Code
	a.ws.CloseNow()
	time.Sleep(3 * h.Grace)
	b := dial(t, url, "Mia")
	b.send(`{"type":"list","on":true}`)
	b.until("nicht in der Liste", func() bool { return b.list != nil && len(b.list) == 0 })
	b.send(`{"type":"join","code":"` + code + `"}`)
	b.until("Platz", func() bool { return b.room != nil && b.room.Me == 1 && !b.room.Seats[0].Online })
	b.until("wieder in der Liste", func() bool { return len(b.list) == 1 })
	a = dial(t, url, "Jaris")
	a.until("zurück", func() bool { return a.room != nil && a.room.Me == 0 && a.room.Host == 0 })
	b.send(`{"type":"leave"}`)
	b.until("draußen", func() bool { return b.room == nil })
	a.ws.CloseNow()
	for range 200 {
		time.Sleep(10 * time.Millisecond)
		h.mu.Lock()
		empty := len(h.rooms) == 0 && h.names["jaris"] == nil
		h.mu.Unlock()
		if empty {
			return
		}
	}
	t.Error("Die verlassene Lobby bleibt offen")
}

// Kommt nur einer zurück und startet, darf die Partie nicht ewig auf den anderen warten.
func TestBotReplacesPlayerLostInLobby(t *testing.T) {
	h, url := setup(t)
	h.Linger = time.Minute
	a := dial(t, url, "Jaris")
	a.send(`{"type":"host","max":2}`)
	a.until("Raum", a.seats(1))
	b := dial(t, url, "Mia")
	b.send(`{"type":"join","code":"` + a.room.Code + `"}`)
	a.until("zu zweit", a.seats(2))
	a.ws.CloseNow()
	b.ws.CloseNow()
	time.Sleep(3 * h.Grace)
	a = dial(t, url, "Jaris")
	a.until("zurück", func() bool { return a.room != nil && a.room.Me == 0 })
	a.send(`{"type":"start"}`)
	a.until("Bot übernimmt", func() bool { return a.view != nil && a.view.Seats[1].Bot })
}

func TestPreview(t *testing.T) {
	h := NewHub()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /t/{code...}", h.Invite)
	get := func(path string) string {
		t.Helper()
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "http://spiel.test"+path, nil))
		if w.Code != 200 || w.Header().Get("X-Robots-Tag") != "noindex" || w.Header().Get("Cache-Control") != "no-cache" || w.Header().Get("Content-Type") != "text/html; charset=utf-8" {
			t.Errorf("%s: Status %d, Header %v", path, w.Code, w.Header())
		}
		if strings.Contains(w.Body.String(), "<script") || strings.Contains(w.Body.String(), "style=") || strings.Contains(w.Body.String(), "ZgotmplZ") {
			t.Errorf("%s: Das verbietet die CSP oder die Vorlage", path)
		}
		return w.Body.String()
	}
	has := func(html string, parts ...string) {
		t.Helper()
		for _, s := range parts {
			if !strings.Contains(html, s) {
				t.Errorf("%q fehlt in\n%s", s, html)
			}
		}
	}

	p := &player{name: "Jaris"}
	r := &room{code: "K7M2Q", mode: modeDurak, host: p, max: 4, seats: []*seat{{name: "Jaris", p: p}}}
	h.rooms = []*room{r}
	for _, path := range []string{"/t/K7M2Q", "/t/k7m2q", "/t/K7M2Q/"} {
		has(get(path),
			`<meta property="og:title" content="Jaris lädt dich ein: Durak">`,
			`content="Noch 3 Plätze frei, komm an den Tisch! Kostenlos, ohne Anmeldung."`,
			`<meta property="og:url" content="https://spiel.test/t/K7M2Q">`,
			`<meta property="og:image" content="https://spiel.test/einladung-durak.png">`,
			`<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="630">`,
			`<meta http-equiv="refresh" content="0; url=/?t=K7M2Q">`, `<a href="/?t=K7M2Q">`)
	}
	r.max = 2
	has(get("/t/K7M2Q"), "Noch 1 Platz frei")
	r.max = 1
	has(get("/t/K7M2Q"), "Der Tisch ist voll")
	r.table = &table{}
	has(get("/t/K7M2Q"), "Die Partie läuft schon")

	// Namen lässt hello so nicht zu, die Vorlage muss trotzdem dichthalten
	p.name = `"><script>alert(1)</script>`
	has(get("/t/K7M2Q"), "&lt;script&gt;")

	for path, target := range map[string]string{"/t/AAAAA": "/?t=AAAAA", "/t/": "/", "/t/%22%3E%3Cscript%3E": "/"} {
		html := get(path)
		has(html, `<meta http-equiv="refresh" content="0; url=`+target+`">`, "https://spiel.test/vorschau.png", "Kostenlos, ohne Anmeldung.")
		if strings.Contains(html, "lädt dich ein") {
			t.Errorf("%s nennt einen Gastgeber", path)
		}
	}
}
