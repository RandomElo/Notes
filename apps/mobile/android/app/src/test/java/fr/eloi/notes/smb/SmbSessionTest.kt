package fr.eloi.notes.smb

import com.hierynomus.mserref.NtStatus
import com.hierynomus.mssmb2.SMB2Dialect
import com.hierynomus.mssmb2.SMB2MessageCommandCode
import com.hierynomus.mssmb2.SMBApiException
import com.hierynomus.protocol.transport.TransportException
import fr.eloi.notes.secrets.SecretStore
import java.io.IOException
import java.net.SocketTimeoutException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class SmbSessionTest {
    private val detail = "detail-a-ne-pas-recopier 192.0.2.10 partage utilisateur"

    private fun refus(statut: NtStatus) = SMBApiException(statut.value, SMB2MessageCommandCode.SMB2_CREATE, detail, null)

    private fun verifier(code: String, erreur: Throwable) {
        val traduite = SmbSession.traduire(erreur)
        assertEquals(code, traduite.code)
        assertFalse(traduite.message!!.contains("detail-a-ne-pas-recopier"))
    }

    @Test
    fun `SMB 3_1_1 seul, signature et chiffrement imposes`() {
        val config = SmbSession.configuration()
        assertEquals(setOf(SMB2Dialect.SMB_3_1_1), config.supportedDialects.toSet())
        assertTrue(config.isSigningRequired)
        assertTrue(config.isEncryptData)
    }

    @Test
    fun `une erreur reseau, meme enveloppee, donne injoignable`() {
        verifier("injoignable", IOException(detail))
        verifier("injoignable", SocketTimeoutException(detail))
        verifier("injoignable", TransportException(detail))
        verifier("injoignable", RuntimeException(detail, IllegalStateException(detail, IOException(detail))))
    }

    @Test
    fun `les statuts SMB donnent leur code, meme enveloppes`() {
        val attendus = mapOf(
            NtStatus.STATUS_LOGON_FAILURE to "identifiants_refuses",
            NtStatus.STATUS_BAD_NETWORK_NAME to "partage_introuvable",
            NtStatus.STATUS_OBJECT_NAME_NOT_FOUND to "introuvable",
            NtStatus.STATUS_OBJECT_NAME_COLLISION to "existe_deja",
            NtStatus.STATUS_DIRECTORY_NOT_EMPTY to "dossier_non_vide",
            NtStatus.STATUS_ACCESS_DENIED to "acces_refuse",
            NtStatus.STATUS_DISK_FULL to "interne",
        )
        for ((statut, code) in attendus) {
            verifier(code, refus(statut))
            verifier(code, RuntimeException(detail, refus(statut)))
        }
    }

    @Test
    fun `une erreur inconnue ne recopie jamais son message`() {
        val traduite = SmbSession.traduire(IllegalStateException(detail, IllegalArgumentException(detail)))
        assertEquals("interne", traduite.code)
        assertEquals("IllegalStateException", traduite.message)
    }

    @Test
    fun `une erreur deja traduite est rendue telle quelle`() {
        val erreur = ErreurSmb("chiffrement_absent", "Refus.")
        assertSame(erreur, SmbSession.traduire(erreur))
    }

    @Test
    fun `le temporaire est un fichier cache du meme dossier`() {
        assertEquals("notes/page/.page.md.ff.tmp", SmbSession.cheminTemporaire("notes/page/page.md", 255))
        assertEquals(".page.md.a.tmp", SmbSession.cheminTemporaire("page.md", 10))
    }

    @Test
    fun `le renommage suit l'ecriture complete`() {
        val gestes = mutableListOf<String>()
        SmbSession.ecrirePuisRenommer({ gestes += "ecrire" }, { gestes += "renommer" }, { gestes += "abandonner" })
        assertEquals(listOf("ecrire", "renommer"), gestes)
    }

    @Test
    fun `une ecriture coupee ne touche pas la cible`() {
        val gestes = mutableListOf<String>()
        val coupure = IOException("coupure")
        val rendue = assertThrows(IOException::class.java) {
            SmbSession.ecrirePuisRenommer({ throw coupure }, { gestes += "renommer" }, { gestes += "abandonner" })
        }
        assertSame(coupure, rendue)
        assertEquals(listOf("abandonner"), gestes)
    }

    @Test
    fun `un renommage refuse abandonne le temporaire et garde l'erreur d'origine`() {
        val refus = IOException("refus")
        var abandonne = false
        val rendue = assertThrows(IOException::class.java) {
            SmbSession.ecrirePuisRenommer({}, { throw refus }, {
                abandonne = true
                throw IllegalStateException("nettoyage impossible")
            })
        }
        assertSame(refus, rendue)
        assertTrue(abandonne)
    }

    @Test
    fun `l'identite du NAS est attendue a chaque adresse, Tailscale comprise`() {
        val connues = object : IdentitesConnues {
            val notees = mutableMapOf<String, String>()
            override fun lire(hote: String) = notees[hote]
            override fun noter(hote: String, identite: String) { notees[hote] = identite }
        }
        val hotes = listOf("192.0.2.10", "nas.exemple")
        assertEquals(null, identiteAttendue(connues, hotes, "192.0.2.10"))
        connues.noter("192.0.2.10", "A")
        assertEquals("A", identiteAttendue(connues, hotes, "192.0.2.10"))
        assertEquals("A", identiteAttendue(connues, hotes, "nas.exemple"))
        assertEquals("A", identiteAttendue(connues, listOf("192.0.2.10"), "192.0.2.10"))
    }

    @Test
    fun `le mot de passe ne part que vers les adresses et le compte saisis`() {
        val saisi = SecretStore.destinataire(listOf("192.0.2.10", "nas.exemple"), "utilisateur")
        assertTrue(SecretStore.destinataireAccepte(saisi, SecretStore.destinataire(listOf("192.0.2.10"), "Utilisateur")))
        assertFalse(SecretStore.destinataireAccepte(saisi, SecretStore.destinataire(listOf("192.0.2.11"), "utilisateur")))
        assertFalse(SecretStore.destinataireAccepte(saisi, SecretStore.destinataire(listOf("192.0.2.10"), "autre")))
        assertTrue(SecretStore.destinataireAccepte(null, saisi))
    }

    @Test
    fun `un chemin qui sort du partage est refuse`() {
        assertEquals("a\\b", SmbSession.smb("a/b"))
        assertEquals("", SmbSession.smb(""))
        for (chemin in listOf("..", "a/../b", "a//b", "/a", "a\\b")) {
            assertThrows(ErreurSmb::class.java) { SmbSession.smb(chemin) }
        }
    }
}
