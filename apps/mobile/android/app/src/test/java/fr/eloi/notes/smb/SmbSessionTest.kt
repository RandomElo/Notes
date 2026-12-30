package fr.eloi.notes.smb

import com.hierynomus.mserref.NtStatus
import com.hierynomus.mssmb2.SMB2Dialect
import com.hierynomus.mssmb2.SMB2MessageCommandCode
import com.hierynomus.mssmb2.SMBApiException
import com.hierynomus.protocol.transport.TransportException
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
}
