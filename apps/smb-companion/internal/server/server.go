// Package server lit les requêtes du main ligne par ligne, les exécute dans
// l'ordre (les lectures de métadonnées se chevauchent) et écrit une réponse par requête. Il ne journalise rien : une
// requête peut porter le mot de passe.
package server

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strconv"
	"sync"

	"notes/smb-companion/internal/protocol"
)

// tailleMaxLigne borne une requête (contenu d'un fichier en base64 compris).
const tailleMaxLigne = 96 << 20

// lecturesSimultanees borne les listages menés de front (voir releverDistant dans packages/core).
const lecturesSimultanees = 6

// Backend est ce que le serveur attend d'une session SMB ouverte.
type Backend interface {
	Identite() string
	Ping() error
	InfosSession() protocol.SessionInfo
	Infos(chemin string) (*protocol.Entry, error)
	Lister(chemin string) ([]protocol.Entry, error)
	Lire(chemin string) ([]byte, error)
	Ecrire(chemin string, contenu []byte) error
	CreerDossier(chemin string) error
	Renommer(chemin, vers string) error
	Supprimer(chemin string) error
	Fermer()
}

// Connector ouvre une session.
type Connector func(ctx context.Context, identifiants protocol.Credentials) (Backend, error)

// ErrorMapper traduit une erreur du backend en erreur du protocole.
type ErrorMapper func(err error) *protocol.ErrorBody

type Server struct {
	connecter Connector
	traduire  ErrorMapper
	session   Backend
}

func Nouveau(connecter Connector, traduire ErrorMapper) *Server {
	return &Server{connecter: connecter, traduire: traduire}
}

// Servir traite les requêtes jusqu'à la fin de l'entrée, puis ferme la
// session. La fin de l'entrée est le signal d'arrêt : si le main disparaît,
// le compagnon s'arrête avec lui.
func (s *Server) Servir(entree io.Reader, sortie io.Writer) error {
	defer s.fermer()

	lecteur := bufio.NewReaderSize(entree, 64<<10)
	encodeur := json.NewEncoder(sortie)

	var (
		ecriture    sync.Mutex
		errEcriture error
		enCours     sync.WaitGroup
		places      = make(chan struct{}, lecturesSimultanees)
	)
	repondre := func(reponse protocol.Response) {
		ecriture.Lock()
		defer ecriture.Unlock()
		if err := encodeur.Encode(reponse); err != nil && errEcriture == nil {
			errEcriture = err
		}
	}
	echecDEcriture := func() error {
		ecriture.Lock()
		defer ecriture.Unlock()
		return errEcriture
	}
	// La session n'est fermée qu'une fois les listages en vol terminés.
	defer enCours.Wait()

	for {
		ligne, err := lireLigne(lecteur)
		var tropLongue *ligneTropLongue
		if errors.As(err, &tropLongue) {
			// La requête est jetée, la session reste ouverte.
			repondre(echec(tropLongue.id, &protocol.ErrorBody{Code: protocol.ErrRequeteInvalide, Message: "requête trop longue"}))
			continue
		}
		if len(ligne) > 0 {
			requete, illisible := analyser(ligne)
			switch {
			case illisible != nil:
				repondre(echec(0, illisible))
			case s.session != nil && (requete.Op == protocol.OpLister || requete.Op == protocol.OpInfos):
				// Les lectures de métadonnées se chevauchent : le relevé n'attend pas chaque aller-retour.
				places <- struct{}{}
				enCours.Add(1)
				go func() {
					defer enCours.Done()
					defer func() { <-places }()
					repondre(s.traiter(requete))
				}()
			default:
				// Toute autre opération attend les lectures en vol, et passe seule, dans l'ordre reçu.
				enCours.Wait()
				repondre(s.traiter(requete))
			}
		}
		if errSortie := echecDEcriture(); errSortie != nil {
			return errSortie
		}
		if errors.Is(err, io.EOF) {
			enCours.Wait()
			return echecDEcriture()
		}
		if err != nil {
			return err
		}
	}
}

// ligneTropLongue porte l'identifiant de la requête refusée, lu à son début.
type ligneTropLongue struct{ id int64 }

func (*ligneTropLongue) Error() string { return "requête trop longue" }

var debutDeRequete = regexp.MustCompile(`^\{"id":(\d{1,18}),`)

// lireLigne rend la ligne suivante. Trop longue, elle est lue jusqu'au bout sans être gardée.
func lireLigne(lecteur *bufio.Reader) ([]byte, error) {
	var ligne []byte
	var refus *ligneTropLongue
	for {
		morceau, err := lecteur.ReadSlice('\n')
		if refus == nil {
			ligne = append(ligne, morceau...)
			if len(ligne) > tailleMaxLigne {
				refus = &ligneTropLongue{}
				if trouve := debutDeRequete.FindSubmatch(ligne[:min(len(ligne), 64)]); trouve != nil {
					refus.id, _ = strconv.ParseInt(string(trouve[1]), 10, 64)
				}
				ligne = nil
			}
		}
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		if refus != nil && (err == nil || errors.Is(err, io.EOF)) {
			return nil, refus
		}
		return ligne, err
	}
}

func analyser(ligne []byte) (protocol.Request, *protocol.ErrorBody) {
	var requete protocol.Request
	if err := json.Unmarshal(ligne, &requete); err != nil {
		return requete, &protocol.ErrorBody{Code: protocol.ErrRequeteInvalide, Message: "JSON illisible"}
	}
	return requete, nil
}

func (s *Server) traiter(requete protocol.Request) protocol.Response {
	resultat, err := s.executer(requete)
	if err != nil {
		return echec(requete.ID, s.traduire(err))
	}
	return protocol.Response{ID: requete.ID, Ok: true, Resultat: resultat}
}

func (s *Server) executer(requete protocol.Request) (any, error) {
	switch requete.Op {
	case protocol.OpConnecter:
		if err := s.ouvrir(requete); err != nil {
			return nil, err
		}
		return protocol.ConnectResult{Identite: s.session.Identite()}, nil
	case protocol.OpDeconnecter:
		s.fermer()
		return nil, nil
	}

	if s.session == nil {
		return nil, &protocol.ErrorBody{Code: protocol.ErrNonConnecte, Message: "aucune session ouverte"}
	}

	switch requete.Op {
	case protocol.OpPing:
		return nil, s.session.Ping()
	case protocol.OpInfosSession:
		return s.session.InfosSession(), nil
	case protocol.OpInfos:
		entree, err := s.session.Infos(requete.Chemin)
		return protocol.StatResult{Entree: entree}, err
	case protocol.OpLister:
		entrees, err := s.session.Lister(requete.Chemin)
		return protocol.ListResult{Entrees: entrees}, err
	case protocol.OpLire:
		contenu, err := s.session.Lire(requete.Chemin)
		if err != nil {
			return nil, err
		}
		return protocol.ReadResult{Contenu: base64.StdEncoding.EncodeToString(contenu)}, nil
	case protocol.OpEcrire:
		contenu, err := base64.StdEncoding.DecodeString(requete.Contenu)
		if err != nil {
			return nil, &protocol.ErrorBody{Code: protocol.ErrRequeteInvalide, Message: "contenu base64 illisible"}
		}
		return nil, s.session.Ecrire(requete.Chemin, contenu)
	case protocol.OpCreerDossier:
		return nil, s.session.CreerDossier(requete.Chemin)
	case protocol.OpRenommer:
		return nil, s.session.Renommer(requete.Chemin, requete.Vers)
	case protocol.OpSupprimer:
		return nil, s.session.Supprimer(requete.Chemin)
	}
	return nil, &protocol.ErrorBody{Code: protocol.ErrRequeteInvalide, Message: "opération inconnue"}
}

func (s *Server) ouvrir(requete protocol.Request) error {
	s.fermer()
	session, err := s.connecter(context.Background(), protocol.Credentials{
		Hote:        requete.Hote,
		Partage:     requete.Partage,
		Utilisateur: requete.Utilisateur,
		MotDePasse:  requete.MotDePasse,
		Identite:    requete.Identite,
	})
	if err != nil {
		return err
	}
	s.session = session
	return nil
}

func (s *Server) fermer() {
	if s.session != nil {
		s.session.Fermer()
		s.session = nil
	}
}

func echec(id int64, erreur *protocol.ErrorBody) protocol.Response {
	return protocol.Response{ID: id, Ok: false, Erreur: erreur}
}
