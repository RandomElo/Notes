package fr.eloi.notes.memos

import java.io.File
import java.io.IOException
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class MemoUploadWorkerTest {
    @get:Rule
    val temporaire = TemporaryFolder()

    private val premier = "memo-2026-01-01-080000.m4a"
    private val second = "memo-2026-01-02-080000.m4a"

    private fun memo(nom: String, contenu: String = nom): File = temporaire.newFile(nom).apply { writeText(contenu) }

    @Test
    fun `seuls les memos non vides au nom attendu partent, du plus ancien au plus recent`() {
        memo(second)
        memo(premier)
        memo("memo-2026-01-03-080000.m4a", "")
        memo("autre.m4a")
        temporaire.newFolder("memo-2026-01-04-080000.m4a")
        assertEquals(listOf(premier, second), MemoUploadWorker.memosEnAttente(temporaire.root).map { it.name })
        assertEquals(emptyList<File>(), MemoUploadWorker.memosEnAttente(File(temporaire.root, "absent")))
    }

    @Test
    fun `un memo est ecrit puis retire du telephone`() {
        val fichier = memo(premier, "son")
        val ecrits = mutableMapOf<String, ByteArray>()
        MemoUploadWorker.envoyer(listOf(fichier), "notes/.notes/memos", { false }) { chemin, contenu -> ecrits[chemin] = contenu }
        assertArrayEquals("son".toByteArray(), ecrits.getValue("notes/.notes/memos/$premier"))
        assertFalse(fichier.exists())
    }

    @Test
    fun `un memo deja sur le NAS n'est pas ecrase`() {
        val fichier = memo(premier)
        MemoUploadWorker.envoyer(listOf(fichier), ".notes/memos", { true }) { _, _ -> throw AssertionError("ecrasement") }
        assertFalse(fichier.exists())
    }

    @Test
    fun `une ecriture qui echoue garde ce memo et les suivants`() {
        val fichiers = listOf(memo(premier), memo(second))
        assertThrows(IOException::class.java) {
            MemoUploadWorker.envoyer(fichiers, ".notes/memos", { false }) { _, _ -> throw IOException("coupure") }
        }
        assertTrue(fichiers.all { it.exists() })
    }

    @Test
    fun `seules les pannes passageres font reessayer`() {
        assertTrue(MemoUploadWorker.aReessayer("injoignable"))
        assertTrue(MemoUploadWorker.aReessayer("interne"))
        for (code in listOf("identifiants_refuses", "partage_introuvable", "chiffrement_absent", "acces_refuse")) {
            assertFalse(code, MemoUploadWorker.aReessayer(code))
        }
    }

    @Test
    fun `le dossier des memos reste sous le dossier des notes`() {
        assertEquals(".notes/memos", MemoUploadWorker.dossierDesMemos(""))
        assertEquals("notes/.notes/memos", MemoUploadWorker.dossierDesMemos("notes"))
        assertTrue(MemoUploadWorker.dossierSur(""))
        assertTrue(MemoUploadWorker.dossierSur("documents/notes"))
        for (dossier in listOf("..", "notes/../autre", "./notes", "notes//page", "c:notes", "notes\\autre", "a*b", "a\u0001b")) {
            assertFalse(dossier, MemoUploadWorker.dossierSur(dossier))
        }
    }
}
