package fr.eloi.notes.secrets

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test

class SauvegardeTest {
    private val clair = "contenu de test".toByteArray()
    private val phrase = "phrase de test assez longue".toCharArray()

    @Test
    fun `aller et retour, sans clair dans le fichier`() {
        val fichier = Sauvegarde.chiffrer(clair, phrase)
        assertFalse(String(fichier, Charsets.ISO_8859_1).contains("contenu de test"))
        assertArrayEquals(clair, Sauvegarde.dechiffrer(fichier, phrase))
    }

    @Test
    fun `refuse une mauvaise phrase, un fichier abime ou etranger`() {
        val fichier = Sauvegarde.chiffrer(clair, phrase)
        assertThrows(Exception::class.java) { Sauvegarde.dechiffrer(fichier, "autre phrase".toCharArray()) }
        val abime = fichier.copyOf().also { it[it.size - 1] = (it[it.size - 1] + 1).toByte() }
        assertThrows(Exception::class.java) { Sauvegarde.dechiffrer(abime, phrase) }
        assertThrows(Exception::class.java) { Sauvegarde.dechiffrer("pas une sauvegarde".toByteArray(), phrase) }
    }
}
