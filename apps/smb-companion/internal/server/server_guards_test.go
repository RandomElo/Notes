package server

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"testing"

	"notes/smb-companion/internal/protocol"
)

func servirAvec(t *testing.T, connecter Connector, entree io.Reader) (string, error) {
	t.Helper()
	var sortie bytes.Buffer
	err := Nouveau(connecter, traduireTest).Servir(entree, &sortie)
	return sortie.String(), err
}

func TestDerniereLigneSansRetour(t *testing.T) {
	sortie, err := servirAvec(t, nil, strings.NewReader(`{"id":5,"op":"ping"}`))
	if err != nil || !strings.Contains(sortie, `"id":5`) {
		t.Fatalf("réponse attendue même sans retour à la ligne : %q %v", sortie, err)
	}
}

func TestReconnexionFermeLaSessionPrecedente(t *testing.T) {
	premier, second := &fauxBackend{}, &fauxBackend{}
	sessions := []*fauxBackend{premier, second}
	connecter := func(context.Context, protocol.Credentials) (Backend, error) {
		s := sessions[0]
		sessions = sessions[1:]
		return s, nil
	}
	_, err := servirAvec(t, connecter, strings.NewReader(connexion+"\n"+connexion+"\n"))
	if err != nil || !premier.ferme || !second.ferme {
		t.Fatalf("sessions non fermées : %v %v %v", premier.ferme, second.ferme, err)
	}
}

func TestConnexionRefuseeLaisseDeconnecte(t *testing.T) {
	connecter := func(context.Context, protocol.Credentials) (Backend, error) {
		return nil, &protocol.ErrorBody{Code: protocol.ErrIdentifiantsRefuses, Message: "non"}
	}
	sortie, err := servirAvec(t, connecter, strings.NewReader(connexion+"\n"+`{"id":2,"op":"ping"}`+"\n"))
	if err != nil || !strings.Contains(sortie, protocol.ErrIdentifiantsRefuses) || !strings.Contains(sortie, protocol.ErrNonConnecte) {
		t.Fatalf("sortie inattendue : %q %v", sortie, err)
	}
}

func TestDeconnecterFermeLaSession(t *testing.T) {
	backend := &fauxBackend{}
	connecter := func(context.Context, protocol.Credentials) (Backend, error) { return backend, nil }
	sortie, err := servirAvec(t, connecter, strings.NewReader(connexion+"\n"+`{"id":2,"op":"deconnecter"}`+"\n"+`{"id":3,"op":"ping"}`+"\n"))
	if err != nil || !backend.ferme || !strings.Contains(sortie, protocol.ErrNonConnecte) {
		t.Fatalf("session non fermée : %q %v", sortie, err)
	}
}

func TestLigneTropLongueRepondUnEchecEtContinue(t *testing.T) {
	entree := io.MultiReader(strings.NewReader(strings.Repeat("a", tailleMaxLigne+1)+"\n"), strings.NewReader(`{"id":2,"op":"ping"}`+"\n"))
	sortie, err := servirAvec(t, nil, entree)
	if err != nil && !errors.Is(err, io.EOF) {
		t.Fatalf("le compagnon ne doit pas s'arrêter : %v", err)
	}
	if !strings.Contains(sortie, `"id":2`) {
		t.Fatalf("la requête suivante doit être traitée : %q", sortie)
	}
}

func TestLigneTropLongueRepondAvecSonIdentifiant(t *testing.T) {
	entree := io.MultiReader(strings.NewReader(`{"id":7,"op":"ecrire","contenu":"`), strings.NewReader(strings.Repeat("a", tailleMaxLigne+1)+`"}`+"\n"))
	sortie, err := servirAvec(t, nil, entree)
	if err != nil || !strings.Contains(sortie, `"id":7,"ok":false`) {
		t.Fatalf("échec attendu pour la requête 7 : %q %v", sortie, err)
	}
}

func TestListagesDeFrontPuisEcritureSeule(t *testing.T) {
	backend := &fauxBackend{fichiers: map[string][]byte{}}
	connecter := func(context.Context, protocol.Credentials) (Backend, error) { return backend, nil }
	requetes := connexion + "\n"
	for id := 2; id <= 40; id++ {
		requetes += fmt.Sprintf(`{"id":%d,"op":"lister","chemin":""}`, id) + "\n"
	}
	requetes += `{"id":41,"op":"ecrire","chemin":"a","contenu":""}` + "\n"
	sortie, err := servirAvec(t, connecter, strings.NewReader(requetes))
	lignes := strings.Split(strings.TrimSpace(sortie), "\n")
	if err != nil || len(lignes) != 41 {
		t.Fatalf("41 réponses attendues : %d %v", len(lignes), err)
	}
	if !strings.HasPrefix(lignes[40], `{"id":41,`) {
		t.Fatalf("l'écriture doit répondre après les listages : %q", lignes[40])
	}
}
