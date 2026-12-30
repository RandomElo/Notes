package smbfs

import (
	"errors"
	"strings"
	"testing"

	"notes/smb-companion/internal/protocol"
)

func TestLireAuPlus(t *testing.T) {
	if contenu, err := lireAuPlus(strings.NewReader("abcd"), 4); err != nil || string(contenu) != "abcd" {
		t.Fatalf("lecture à la limite : %q %v", contenu, err)
	}
	var refus *protocol.ErrorBody
	if _, err := lireAuPlus(strings.NewReader("abcde"), 4); !errors.As(err, &refus) || refus.Code != protocol.ErrRequeteInvalide {
		t.Fatalf("refus attendu : %v", err)
	}
}

func TestVerifierIdentite(t *testing.T) {
	if verifierIdentite("", "aa") != nil || verifierIdentite("aa", "aa") != nil {
		t.Fatal("première connexion et même machine acceptées")
	}
	var refus *protocol.ErrorBody
	if !errors.As(verifierIdentite("aa", "bb"), &refus) || refus.Code != protocol.ErrIdentiteInconnue {
		t.Fatal("autre machine refusée")
	}
}
