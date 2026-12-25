package lobby

import (
	crand "crypto/rand"
	"errors"
	"fmt"
	"html/template"
	"log"
	"net/http"
	"regexp"
	"slices"
	"strings"
)

// Einladungen: Jeder Raum hat einen zufälligen Code. /t/CODE zeigt Messengern eine Vorschau und schickt Menschen ins Spiel.

// codeAlphabet ohne 0/O und 1/I/L, damit man den Code auch vorlesen und abtippen kann
const codeAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

var (
	validCode = regexp.MustCompile(`^[` + codeAlphabet + `]{5}$`)
	errGone   = errors.New("Den Tisch gibt es nicht mehr")
)

// newCode würfelt einen Code, den gerade kein anderer Raum hat.
func (h *Hub) newCode() string {
	for {
		code, b := "", make([]byte, 1)
		for len(code) < 5 {
			crand.Read(b)
			if i := int(b[0] & 31); i < len(codeAlphabet) { // sonst neu, damit alle Zeichen gleich oft kommen
				code += codeAlphabet[i : i+1]
			}
		}
		if h.byCode(code) == nil {
			return code
		}
	}
}

func cleanCode(s string) string { return strings.ToUpper(strings.Trim(s, " /")) }

func (h *Hub) byCode(code string) *room {
	i := slices.IndexFunc(h.rooms, func(r *room) bool { return r.code == code })
	if i < 0 {
		return nil
	}
	return h.rooms[i]
}

// joinCode: über den Einladungslink an den Tisch. Ist kein Platz frei oder läuft die Partie, schaut man zu.
func (h *Hub) joinCode(p *player, code string) error {
	if p.room != nil || p.watch != nil {
		return errInRoom
	}
	r := h.byCode(cleanCode(code))
	switch {
	case r == nil:
		return errGone
	case r.hasSeat(p), r.table == nil && len(r.seats) < r.max:
		return h.sit(p, r)
	}
	return h.spectate(p, r)
}

// ---- Vorschau ----

type preview struct{ Title, Text, URL, Image, Alt, Target string }

// modeInfo: Name und Beschreibung des Vorschaubilds (scripts/banner.ts)
var modeInfo = map[string]struct{ name, alt string }{
	modeScheisskopf: {"Scheißkopf", "Pixelbild: Günter prostet, Uschi haut wütend auf den Tisch. Dazwischen steht: Scheißkopf, komm an den Tisch!"},
	modeDurak:       {"Durak", "Pixelbild: Kalle prostet, Horst haut wütend auf den Tisch. Dazwischen steht: Durak, komm an den Tisch!"},
	modeArschloch:   {"Arschloch", "Pixelbild: Manni lacht, Elke haut wütend auf den Tisch. Dazwischen steht: Arschloch, komm an den Tisch!"},
}

// Die CSP verbietet Inline-Styles. Ohne die alten Farbattribute blitzte die Seite vor dem dunklen Spiel hell auf.
var previewPage = template.Must(template.New("t").Parse(`<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{.Title}}</title>
<meta name="description" content="{{.Text}}">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#14101f">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Scheißkopf">
<meta property="og:locale" content="de_DE">
<meta property="og:title" content="{{.Title}}">
<meta property="og:description" content="{{.Text}}">
<meta property="og:url" content="{{.URL}}">
<meta property="og:image" content="{{.Image}}">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{{.Alt}}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{{.Title}}">
<meta name="twitter:description" content="{{.Text}}">
<meta name="twitter:image" content="{{.Image}}">
<meta name="twitter:image:alt" content="{{.Alt}}">
<meta http-equiv="refresh" content="0; url={{.Target}}">
</head>
<body bgcolor="#14101f" text="#f4e6c1" link="#eda63a" vlink="#eda63a">
<h1>{{.Title}}</h1>
<p>{{.Text}}</p>
<p><a href="{{.Target}}">Zum Tisch</a></p>
</body>
</html>
`))

// Invite beantwortet /t/CODE. Auch ohne Tisch kommt eine Vorschau mit Status 200, dann ohne Namen.
func (h *Hub) Invite(w http.ResponseWriter, r *http.Request) {
	code, origin := cleanCode(r.PathValue("code")), "https://"+r.Host
	v := preview{
		Title: "Scheißkopf: Komm an den Tisch!", Text: "Scheißkopf, Durak und Arschloch mit Freunden im Browser. Kostenlos, ohne Anmeldung.",
		URL: origin + "/", Image: origin + "/vorschau.png", Target: "/",
		Alt: "Pixelbild: Günter prostet, Uschi haut wütend auf den Tisch, dazwischen die Sonderkarten von Scheißkopf. Darüber steht: Einer verliert immer.",
	}
	if validCode.MatchString(code) {
		v.URL, v.Target = origin+"/t/"+code, "/?t="+code
		h.describe(code, origin, &v)
	}
	head := w.Header()
	head.Set("Content-Type", "text/html; charset=utf-8")
	head.Set("Cache-Control", "no-cache")
	head.Set("X-Robots-Tag", "noindex")
	if err := previewPage.Execute(w, v); err != nil {
		log.Printf("Vorschau: %v", err)
	}
}

// describe trägt den Tisch in die Vorschau ein, falls es ihn gibt. Die Sperre gilt nur fürs Lesen.
func (h *Hub) describe(code, origin string, v *preview) {
	h.mu.Lock()
	defer h.mu.Unlock()
	r := h.byCode(code)
	if r == nil {
		return
	}
	free, info := r.max-len(r.seats), modeInfo[r.mode]
	seats := fmt.Sprintf("Noch %d Plätze frei, komm an den Tisch!", free)
	switch {
	case r.table != nil:
		seats = "Die Partie läuft schon, zuschauen geht immer."
	case free == 0:
		seats = "Der Tisch ist voll, zuschauen geht immer."
	case free == 1:
		seats = "Noch 1 Platz frei, komm an den Tisch!"
	}
	v.Title, v.Text = r.host.name+" lädt dich ein: "+info.name, seats+" Kostenlos, ohne Anmeldung."
	v.Image, v.Alt = origin+"/einladung-"+r.mode+".png", info.alt
}
