package com.agentworkspace.android.spike

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Seals and opens a secret with an AES-GCM key of the Android Keystore. The key never leaves the
 * Keystore. The current app has the same box in android/app (`KeystoreSecretBox`), which is an
 * application module: a later step moves it to android/identity, so both apps use one copy.
 */
@CapacitorPlugin(name = "AwKeystore")
class AwKeystorePlugin : Plugin() {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(ALIAS, null) as SecretKey?)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE)
        generator.init(
            KeyGenParameterSpec
                .Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(KEY_BITS)
                .build(),
        )
        return generator.generateKey()
    }

    @PluginMethod
    fun seal(call: PluginCall) {
        val text = call.getString("text") ?: return call.reject("text is missing")
        val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val sealed = cipher.iv + cipher.doFinal(text.toByteArray())
        call.resolve(JSObject().put("sealed", Base64.encodeToString(sealed, Base64.NO_WRAP)))
    }

    @PluginMethod
    fun open(call: PluginCall) {
        val sealed = Base64.decode(call.getString("sealed") ?: return call.reject("sealed is missing"), Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, sealed, 0, IV_BYTES))
        val text = String(cipher.doFinal(sealed, IV_BYTES, sealed.size - IV_BYTES))
        call.resolve(JSObject().put("text", text))
    }

    private companion object {
        const val STORE = "AndroidKeyStore"
        const val ALIAS = "aw-spike-secret-box"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val KEY_BITS = 256
        const val TAG_BITS = 128
        const val IV_BYTES = 12
    }
}
