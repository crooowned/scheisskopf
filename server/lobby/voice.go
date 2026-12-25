package lobby

import (
	"encoding/base64"
	"encoding/json"
	"time"
)

// Sprachmemos: Der Server reicht sie nur weiter. Er speichert und protokolliert sie nicht und wertet sie nicht aus.

const (
	// IMA-ADPCM, 16 kHz mono, 4 Bit: 8000 Bytes je Sekunde, wie in memo/adpcm.ts
	voiceMin = 2400     // 0,3 Sekunden
	voiceMax = 8 * 8000 // 8 Sekunden
	// voicePause zwischen zwei Memos, etwas kürzer als PAUSE im Client
	voicePause = 2 * time.Second
	// voiceQueue: So viele Memos warten höchstens auf eine langsame Verbindung, weitere fallen für sie weg
	voiceQueue = 2
	// voiceTimeout: Ein Memo darf auf einer langsamen Verbindung länger brauchen als andere Nachrichten
	voiceTimeout = 30 * time.Second
)

// maxVoiceMessage: das längste Memo als base64 und das JSON drumherum
var maxVoiceMessage = int64(base64.StdEncoding.EncodedLen(voiceMax) + 256)

// sendVoice blockiert nicht und trennt niemanden: Wer nicht hinterherkommt, verpasst das Memo.
func (c *client) sendVoice(b []byte) {
	select {
	case c.voice <- b:
	default:
	}
}

func validVoice(audio string) bool {
	if len(audio) > base64.StdEncoding.EncodedLen(voiceMax) {
		return false
	}
	raw, err := base64.StdEncoding.Strict().DecodeString(audio)
	// DecodeString überliest Zeilenumbrüche, daher auch die Länge vergleichen
	return err == nil && len(raw) >= voiceMin && len(raw) <= voiceMax && base64.StdEncoding.EncodedLen(len(raw)) == len(audio)
}

// voice schickt ein Memo von p an alle anderen im Raum, auch an Zuschauer. Sprechen darf nur, wer mitspielt:
// Zuschauen kann jeder über die öffentliche Liste. Zu schnelle fallen still weg.
func (h *Hub) voice(p *player, audio string) error {
	r := p.room
	if r == nil || r.table == nil || r.table.status != "game" {
		return errNotNow
	}
	if time.Since(p.spoke) < voicePause {
		return nil
	}
	p.spoke = time.Now()
	if !validVoice(audio) {
		return errNotNow
	}
	b, err := json.Marshal(msg{"type": "voice", "seat": r.seatOf(p), "name": p.name, "audio": audio})
	if err != nil {
		panic(err) // nur eigene Datentypen
	}
	hear := func(o *player) {
		if o != nil && o != p && o.conn != nil && !o.away {
			o.conn.sendVoice(b)
		}
	}
	for _, s := range r.seats {
		hear(s.p)
	}
	for _, w := range r.watchers {
		hear(w)
	}
	return nil
}
