package com.agentworkspace.control

import com.agentworkspace.shared.files.WorkspaceFiles
import com.agentworkspace.shared.files.WorkspaceWriter
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull
import java.nio.file.Files
import java.nio.file.LinkOption
import java.nio.file.Path
import java.nio.file.attribute.BasicFileAttributes
import java.security.MessageDigest

/**
 * One image of a message (openspec image-attachments): a record of `task.created`, `message.sent`,
 * `message.human` or `inbox.ask`. [path] is `artifacts/<device>/<name>`, relative to the owner folder.
 */
data class Attachment(
    val path: String,
    val size: Long,
    val sha256: String,
    val type: String,
) {
    val name: String get() = path.substringAfterLast('/')

    /** The device that wrote the image: the second part of [path]. */
    val device: String get() = path.split('/').getOrElse(1) { "" }

    companion object {
        private fun JsonObject.text(key: String): String? =
            (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

        /** The records of the field `attachments` of an event data or a chat item; a bad record is left out. */
        fun listOf(data: JsonObject?): List<Attachment> =
            (data?.get("attachments") as? JsonArray).orEmpty().mapNotNull { item ->
                val record = item as? JsonObject ?: return@mapNotNull null
                val path = record.text("path")?.takeIf { AttachmentRules.PATH.matches(it) } ?: return@mapNotNull null
                val type = record.text("type")?.takeIf { it in AttachmentRules.TYPES } ?: return@mapNotNull null
                Attachment(
                    path = path,
                    size = (record["size"] as? JsonPrimitive)?.longOrNull ?: return@mapNotNull null,
                    sha256 = record.text("sha256").orEmpty(),
                    type = type,
                )
            }
    }
}

/** An image that the person chose, after the downscale: its bytes, its type and its file name. */
class ImageInput(
    val bytes: ByteArray,
    val type: String,
    val name: String,
)

/** The rules of the images of a message (openspec image-attachments, design decision D3). */
object AttachmentRules {
    /** `MAX_ATTACHMENT_BYTES` of shared/schema/src/common.ts: 2.5 MiB. */
    const val MAX_ATTACHMENT_BYTES = 2_621_440L

    /** `MAX_ATTACHMENTS` of shared/schema/src/common.ts. */
    const val MAX_ATTACHMENTS = 5

    /** The largest input file: 50 MiB. */
    const val MAX_INPUT_BYTES = 50L * 1024 * 1024

    const val MAX_NAME = 100

    const val TOO_MANY = "At most 5 images"
    const val WRONG_TYPE = "Only PNG, JPEG, WebP or GIF images"
    const val TOO_LARGE = "Image too large"

    /** The 4 types and the extension of each. */
    val TYPES = mapOf("image/png" to "png", "image/jpeg" to "jpg", "image/webp" to "webp", "image/gif" to "gif")

    /** The other extensions that a type keeps. */
    private val ALSO = mapOf("image/jpeg" to setOf("jpeg"))

    /** The path of a record, as the schema: `artifacts/<device>/<name>`. */
    val PATH = Regex("^artifacts/[a-z0-9]+(?:-[a-z0-9]+)*/[A-Za-z0-9_-][A-Za-z0-9._-]*\\z")

    /**
     * The number of [picked] images that fit next to [current] images, and the text for the person
     * when some do not fit (spec "Sixth image").
     */
    fun fit(
        current: Int,
        picked: Int,
    ): Pair<Int, String?> {
        val room = (MAX_ATTACHMENTS - current).coerceAtLeast(0)
        return if (picked > room) room to TOO_MANY else picked to null
    }

    /** Null when [images] can go with one message, else the text for the person. */
    fun problem(images: List<ImageInput>): String? =
        when {
            images.size > MAX_ATTACHMENTS -> TOO_MANY
            images.any { it.type !in TYPES } -> WRONG_TYPE
            images.any { it.bytes.isEmpty() || it.bytes.size > MAX_ATTACHMENT_BYTES } -> TOO_LARGE
            else -> null
        }

    /** Null for a type that a message can have, else the text for the person. */
    fun typeProblem(type: String?): String? = if (type in TYPES) null else WRONG_TYPE

    /**
     * A file name for [name] of [type]: only `[A-Za-z0-9._-]`, no leading dot, at most [MAX_NAME]
     * characters, and an extension of the type.
     */
    fun fileName(
        name: String,
        type: String,
    ): String {
        val ext = requireNotNull(TYPES[type]) { "Not an image type: $type" }
        val clean = name.substringAfterLast('/').replace(Regex("[^A-Za-z0-9._-]"), "-")
        val dot = clean.lastIndexOf('.')
        val given = if (dot > 0) clean.substring(dot + 1).lowercase() else ""
        val keep = given == ext || given in ALSO[type].orEmpty()
        val base = (if (dot > 0) clean.substring(0, dot) else clean).trimStart('.').ifEmpty { "image" }
        val suffix = ".${if (keep) given else ext}"
        return base.take(MAX_NAME - suffix.length) + suffix
    }

    /**
     * [name], or `<n>-<name>` with the first n from 2 that [taken] does not have (spec "Two pasted
     * images"). The result has at most [MAX_NAME] characters.
     */
    fun freeName(
        name: String,
        taken: (String) -> Boolean,
    ): String {
        if (!taken(name)) return name
        var n = 2
        while (true) {
            val prefix = "$n-"
            val candidate = prefix + name.takeLast(MAX_NAME - prefix.length)
            if (!taken(candidate)) return candidate
            n++
        }
    }

    /** The sha256 of [bytes] as 64 lowercase hex digits, as in the record. */
    @OptIn(ExperimentalStdlibApi::class)
    fun sha256(bytes: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(bytes).toHexString()
}

/**
 * The downscale rule of an image (design decision D3): an image of at most [AttachmentRules.MAX_ATTACHMENT_BYTES]
 * is sent as it is. A larger one is scaled to a long side of at most [MAX_SIDE] px and encoded as JPEG
 * at [QUALITY], then scaled by [STEP] again while it is over the limit. The app gives the encoder.
 */
object Downscale {
    const val MAX_SIDE = 4096
    const val QUALITY = 85
    const val STEP = 0.8

    /** The smallest long side: below it the image stays too large, and the app refuses it. */
    const val MIN_SIDE = 64

    sealed interface Result {
        /** Send the input bytes. */
        data object Keep : Result

        /** Send these JPEG bytes. */
        class Encoded(
            val bytes: ByteArray,
            val width: Int,
            val height: Int,
        ) : Result

        data class Refused(
            val message: String,
        ) : Result
    }

    /** The size of [width] × [height] with a long side of at most [max], the aspect ratio kept. */
    fun fit(
        width: Int,
        height: Int,
        max: Int = MAX_SIDE,
    ): Pair<Int, Int> {
        val long = maxOf(width, height)
        if (long <= max) return width to height
        val scale = max.toDouble() / long
        return maxOf(1, (width * scale).toInt()) to maxOf(1, (height * scale).toInt())
    }

    /**
     * The rule for an input of [size] bytes and [width] × [height] px. [encode] decodes the input at the
     * given size and gives the JPEG bytes.
     */
    fun run(
        size: Long,
        width: Int,
        height: Int,
        encode: (Int, Int) -> ByteArray,
    ): Result {
        if (size > AttachmentRules.MAX_INPUT_BYTES) return Result.Refused(AttachmentRules.TOO_LARGE)
        if (size <= AttachmentRules.MAX_ATTACHMENT_BYTES) return Result.Keep
        var (w, h) = fit(width, height)
        while (maxOf(w, h) >= MIN_SIDE) {
            val bytes = encode(w, h)
            if (bytes.size <= AttachmentRules.MAX_ATTACHMENT_BYTES) return Result.Encoded(bytes, w, h)
            w = maxOf(1, (w * STEP).toInt())
            h = maxOf(1, (h * STEP).toInt())
        }
        return Result.Refused(AttachmentRules.TOO_LARGE)
    }
}

/**
 * The image writes of the phone (design decision D2): each image goes to `artifacts/<device>/` of its
 * owner folder (`tasks/<task id>` or `tasks/inbox`) through the phone file layer, before the event.
 */
class AttachmentWriter(
    private val writer: WorkspaceWriter,
    private val files: WorkspaceFiles,
    private val device: String,
    /** A targeted scan of a written image file, before the event (the app: `engine.wrote`). */
    val afterImage: suspend (String) -> Unit = {},
) {
    /** Writes [images] into `tasks/<owner>/artifacts/<device>/` and gives their records, in order. */
    fun write(
        owner: String,
        images: List<ImageInput>,
    ): List<Attachment> {
        val used = mutableSetOf<String>()
        val written = mutableListOf<Attachment>()
        try {
            for (image in images) {
                val name =
                    AttachmentRules.freeName(AttachmentRules.fileName(image.name, image.type)) {
                        it in used || files.exists(file(owner, "artifacts/$device/$it"))
                    }
                used += name
                val path = "artifacts/$device/$name"
                writer.writeAtomic(file(owner, path), image.bytes)
                written += Attachment(path, image.bytes.size.toLong(), AttachmentRules.sha256(image.bytes), image.type)
            }
        } catch (e: java.io.IOException) {
            remove(owner, written)
            throw e
        }
        return written
    }

    /** Removes the images of an event that the phone did not write. */
    fun remove(
        owner: String,
        written: List<Attachment>,
    ) {
        for (item in written) runCatching { writer.delete(file(owner, item.path)) }
    }

    companion object {
        /** The owner folder of the Inbox asks: `tasks/inbox/`. */
        const val INBOX = "inbox"

        /** The path from the workspace root. */
        fun file(
            owner: String,
            path: String,
        ): String = "tasks/$owner/$path"
    }
}

/**
 * The read of an image file of the workspace for a thumbnail or the viewer. A peer can sync a symbolic
 * link into the folder, so the read refuses a link in the path, a file that is not a regular file and
 * a file larger than [AttachmentRules.MAX_ATTACHMENT_BYTES].
 */
object ImageFiles {
    /** The bytes of [row] under the workspace [root], or null. */
    fun read(
        root: Path,
        row: ArtifactRow,
    ): ByteArray? {
        if (!ArtifactList.isArtifactPath(row.task, row.path) || !AttachmentRules.PATH.matches(row.path)) return null
        var current = root
        for (part in row.file.split('/')) {
            current = current.resolve(part)
            val attrs =
                runCatching {
                    Files.readAttributes(current, BasicFileAttributes::class.java, LinkOption.NOFOLLOW_LINKS)
                }.getOrNull() ?: return null
            if (attrs.isSymbolicLink) return null
        }
        val attrs = Files.readAttributes(current, BasicFileAttributes::class.java, LinkOption.NOFOLLOW_LINKS)
        if (!attrs.isRegularFile || attrs.size() > AttachmentRules.MAX_ATTACHMENT_BYTES) return null
        return runCatching { Files.readAllBytes(current) }.getOrNull()
    }
}
