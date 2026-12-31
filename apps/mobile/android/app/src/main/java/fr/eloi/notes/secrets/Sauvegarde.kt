package fr.eloi.notes.secrets

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Fichier de sauvegarde des réglages (docs/spec/securite.md) : AES-256-GCM, clé tirée d'une
 * phrase de passe par PBKDF2-HMAC-SHA256. Format : marque, sel, vecteur, contenu chiffré.
 * La marque porte la version du format et est authentifiée avec le contenu.
 */
object Sauvegarde {
    private val marque = "NOTESREG1".toByteArray()
    private const val TAILLE_SEL = 16
    private const val TAILLE_IV = 12
    private const val ITERATIONS = 600_000

    fun chiffrer(clair: ByteArray, phrase: CharArray): ByteArray {
        val hasard = SecureRandom()
        val sel = ByteArray(TAILLE_SEL).also(hasard::nextBytes)
        val iv = ByteArray(TAILLE_IV).also(hasard::nextBytes)
        return marque + sel + iv + chiffreur(Cipher.ENCRYPT_MODE, phrase, sel, iv).doFinal(clair)
    }

    /** Lève une exception si le fichier n'est pas une sauvegarde, s'il est abîmé ou si la phrase est fausse. */
    fun dechiffrer(fichier: ByteArray, phrase: CharArray): ByteArray {
        val debut = marque.size + TAILLE_SEL + TAILLE_IV
        require(fichier.size > debut && fichier.copyOfRange(0, marque.size).contentEquals(marque))
        val sel = fichier.copyOfRange(marque.size, marque.size + TAILLE_SEL)
        val iv = fichier.copyOfRange(marque.size + TAILLE_SEL, debut)
        return chiffreur(Cipher.DECRYPT_MODE, phrase, sel, iv).doFinal(fichier, debut, fichier.size - debut)
    }

    private fun chiffreur(mode: Int, phrase: CharArray, sel: ByteArray, iv: ByteArray): Cipher {
        val derivation = PBEKeySpec(phrase, sel, ITERATIONS, 256)
        val octets = try {
            SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(derivation).encoded
        } finally {
            derivation.clearPassword()
        }
        return try {
            Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(mode, SecretKeySpec(octets, "AES"), GCMParameterSpec(128, iv))
                updateAAD(marque)
            }
        } finally {
            octets.fill(0)
        }
    }
}
