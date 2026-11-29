package com.agentworkspace.control

import com.agentworkspace.control.TestWorkspace.Companion.AW7
import com.agentworkspace.shared.files.NioWorkspaceFiles
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.nio.file.Files
import java.nio.file.Path
import kotlin.io.path.readBytes
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The images of a message on the phone (openspec image-attachments, tasks 5.2 and 5.3). */
class AttachmentsTest {
    private val card = "01a20400-0000-7000-8000-000000000901"

    private val sourceLine =
        "{\"v\":1,\"id\":\"01a203a2-0000-7000-8000-00000000c000\",\"hlc\":\"2026-11-22T14:00:00.000Z#0000\"," +
            "\"dev\":\"macbook-pro\",\"type\":\"source.configured\",\"by\":\"human@macbook-pro\",\"data\":{" +
            "\"source\":\"mattermost\",\"kind\":\"mattermost\",\"name\":\"Mattermost\"," +
            "\"server_url\":\"https://chat.example.com\",\"credential\":\"mattermost-alex\"," +
            "\"collector\":\"ubuntu-01\"}}"

    private val cardLine =
        "{\"v\":1,\"id\":\"01a203a2-0000-7000-8000-00000000c001\",\"hlc\":\"2026-11-22T14:21:10.000Z#0000\"," +
            "\"dev\":\"ubuntu-01\",\"type\":\"inbox.card_added\",\"by\":\"aw@ubuntu-01\"," +
            "\"data\":{\"card\":\"$card\"," +
            "\"source\":\"mattermost\"," +
            "\"conversation\":{\"id\":\"dm-lan\",\"name\":\"@lan.pham\",\"kind\":\"direct\"}," +
            "\"thread\":null,\"category\":\"question\"," +
            "\"title\":\"Which Node version runs on staging?\"," +
            "\"answer\":{\"text\":\"Node 26.\",\"from\":null},\"messages\":[{\"id\":\"m1\",\"author\":\"lan.pham\"," +
            "\"at\":\"2026-11-22T14:20:00.000Z\",\"text\":\"Which Node version?\"}]}}"

    private fun png(size: Int = 64): ByteArray = ByteArray(size) { (it % 251).toByte() }

    private fun image(
        name: String = "image.png",
        type: String = "image/png",
        bytes: ByteArray = png(),
    ) = ImageInput(bytes, type, name)

    /** Each object below [element] with the key [key]. */
    private fun find(
        element: JsonElement,
        key: String,
    ): List<JsonElement> =
        when (element) {
            is JsonObject -> element.flatMap { (k, v) -> (if (k == key) listOf(v) else emptyList()) + find(v, key) }
            is JsonArray -> element.flatMap { find(it, key) }
            else -> emptyList()
        }

    @Test
    fun theLimitsAreTheLimitsOfTheEventSchema() {
        val schema =
            Path
                .of(requireNotNull(System.getProperty("aw.schema.dir")))
                .resolve("schemas/event.v1.schema.json")
        val json = Json.parseToJsonElement(Files.readAllBytes(schema).decodeToString())
        val fields = find(json, "attachments").map { it.jsonObject }
        assertEquals(4, fields.size, "the 4 events with images")
        for (field in fields) {
            assertEquals(AttachmentRules.MAX_ATTACHMENTS.toLong(), field.getValue("maxItems").jsonPrimitive.long)
            val size =
                field
                    .getValue("items")
                    .jsonObject
                    .getValue("properties")
                    .jsonObject
                    .getValue("size")
                    .jsonObject
            assertEquals(AttachmentRules.MAX_ATTACHMENT_BYTES, size.getValue("maximum").jsonPrimitive.long)
        }
    }

    @Test
    fun aFileNameHasOnlySafeCharactersAndAnExtensionOfTheType() {
        assertEquals("screen.png", AttachmentRules.fileName("screen.png", "image/png"))
        assertEquals("photo.jpeg", AttachmentRules.fileName("photo.jpeg", "image/jpeg"))
        assertEquals("IMG-2026-11-30.jpg", AttachmentRules.fileName("IMG 2026:11:30.HEIC", "image/jpeg"))
        assertEquals("hidden.png", AttachmentRules.fileName("..hidden.png", "image/png"))
        assertEquals("image.webp", AttachmentRules.fileName("", "image/webp"))
        assertEquals("passwd.gif", AttachmentRules.fileName("../../etc/passwd", "image/gif"))
        val long = AttachmentRules.fileName("a".repeat(300) + ".png", "image/png")
        assertEquals(100, long.length)
        assertTrue(long.endsWith(".png"))
        for (name in listOf("screen.png", "IMG-2026-11-30.jpg", "hidden.png", long)) {
            assertTrue(AttachmentRules.PATH.matches("artifacts/pixel-9/$name"), name)
        }
    }

    @Test
    fun anExistingNameGetsTheFirstFreeNumber() {
        val taken = setOf("image.png", "2-image.png")
        assertEquals("shot.png", AttachmentRules.freeName("shot.png") { it in taken })
        assertEquals("3-image.png", AttachmentRules.freeName("image.png") { it in taken })
        val long = "b".repeat(96) + ".png"
        assertEquals(100, AttachmentRules.freeName(long) { it == long }.length)
    }

    @Test
    fun theBoxTakesAtMost5Images() {
        assertEquals(3 to null, AttachmentRules.fit(2, 3))
        assertEquals(1 to AttachmentRules.TOO_MANY, AttachmentRules.fit(4, 2))
        assertEquals(0 to AttachmentRules.TOO_MANY, AttachmentRules.fit(5, 1))
        assertNull(AttachmentRules.typeProblem("image/webp"))
        assertEquals("Only PNG, JPEG, WebP or GIF images", AttachmentRules.typeProblem("application/pdf"))
    }

    @Test
    fun aSmallImageIsSentAsItIs() {
        var calls = 0
        val result = Downscale.run(400L * 1024, 1200, 800) { _, _ -> ByteArray(1).also { calls++ } }
        assertEquals(Downscale.Result.Keep, result)
        assertEquals(0, calls)
        assertEquals(
            Downscale.Result.Keep,
            Downscale.run(AttachmentRules.MAX_ATTACHMENT_BYTES, 1200, 800) { _, _ -> error("no encode") },
        )
    }

    @Test
    fun aLargePhotoIsScaledTo4096PxThenBy08UntilItFits() {
        // A JPEG of 9 MiB and 6000 × 4000 px; the fake encoder gives 0.5 byte per pixel.
        val sizes = mutableListOf<Pair<Int, Int>>()
        val result =
            Downscale.run(9L * 1024 * 1024, 6000, 4000) { w, h ->
                sizes += w to h
                ByteArray(w * h / 2)
            }
        val encoded = assertIs<Downscale.Result.Encoded>(result)
        assertEquals(4096 to 2730, sizes.first())
        assertEquals(listOf(4096 to 2730, 3276 to 2184, 2620 to 1747), sizes)
        assertTrue(encoded.bytes.size <= AttachmentRules.MAX_ATTACHMENT_BYTES)
        assertTrue(maxOf(encoded.width, encoded.height) <= Downscale.MAX_SIDE)
        assertEquals(1500 to 4096, Downscale.fit(2000, 5461))
    }

    @Test
    fun anInputOver50MiBOrAnImageThatNeverFitsIsRefused() {
        assertEquals(
            Downscale.Result.Refused("Image too large"),
            Downscale.run(AttachmentRules.MAX_INPUT_BYTES + 1, 6000, 4000) { _, _ -> error("no encode") },
        )
        assertEquals(
            Downscale.Result.Refused("Image too large"),
            Downscale.run(10L * 1024 * 1024, 6000, 4000) { _, _ -> ByteArray(3 * 1024 * 1024) },
        )
    }

    @Test
    fun aMessageWritesTheImagesThenTheEventWithTheirRecords() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                ws.clock.time += 1_000
                val first = png(100)
                val second = png(200)
                val done =
                    assertIs<ActionResult.Done>(
                        ws.actions(model).sendMessage(
                            AW7,
                            "Fix this layout",
                            listOf(image(bytes = first), image(bytes = second)),
                        ),
                    )
                val dir = "tasks/$AW7/artifacts/pixel-9"
                assertContentEquals(first, ws.root.resolve("$dir/image.png").readBytes())
                assertContentEquals(second, ws.root.resolve("$dir/2-image.png").readBytes())
                assertEquals(listOf("$dir/image.png", "$dir/2-image.png"), ws.scanned)
                assertEquals(listOf(done.path), ws.written)
                ws.refresh()
                val sent = model.thread(AW7).items.last { it.kind == ThreadKind.SENT }
                assertEquals("Fix this layout", sent.text)
                assertTrue(sent.applied)
                assertEquals(
                    listOf(
                        Attachment("artifacts/pixel-9/image.png", 100, AttachmentRules.sha256(first), "image/png"),
                        Attachment("artifacts/pixel-9/2-image.png", 200, AttachmentRules.sha256(second), "image/png"),
                    ),
                    sent.attachments,
                )
                // The images count as artifacts of the task, on this phone.
                val local = ArtifactList.localSize(NioWorkspaceFiles(ws.root))
                val rows = ArtifactList.of(AW7, model.artifactEvents(AW7), emptySet(), local)
                assertEquals(
                    listOf(
                        "artifacts/pixel-9/image.png" to ArtifactState.LOCAL,
                        "artifacts/pixel-9/2-image.png" to ArtifactState.LOCAL,
                    ),
                    rows.map { it.path to it.state },
                )
            }
        }

    @Test
    fun aTaskMessageCanHaveImagesAndNoText() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                assertEquals(ActionResult.Refused("Write a message."), actions.sendMessage(AW7, " "))
                ws.clock.time += 1_000
                assertIs<ActionResult.Done>(actions.sendMessage(AW7, "", listOf(image("screen.png"))))
                ws.refresh()
                val sent = model.thread(AW7).items.last { it.kind == ThreadKind.SENT }
                assertEquals("", sent.text)
                assertEquals(listOf("screen.png"), sent.attachments.map { it.name })
            }
        }

    @Test
    fun aSixthImageOrAnotherTypeIsRefusedAndNothingIsWritten() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                assertEquals(
                    ActionResult.Refused("At most 5 images"),
                    actions.sendMessage(AW7, "Six", List(6) { image("i$it.png") }),
                )
                assertEquals(
                    ActionResult.Refused("Only PNG, JPEG, WebP or GIF images"),
                    actions.sendMessage(AW7, "A PDF", listOf(image("notes.pdf", "application/pdf"))),
                )
                assertEquals(
                    ActionResult.Refused("Image too large"),
                    actions.sendMessage(
                        AW7,
                        "Big",
                        listOf(image(bytes = ByteArray(AttachmentRules.MAX_ATTACHMENT_BYTES.toInt() + 1))),
                    ),
                )
                assertTrue(ws.written.isEmpty())
                assertTrue(!Files.exists(ws.root.resolve("tasks/$AW7/artifacts/pixel-9")))
            }
        }

    @Test
    fun aNewTaskHasTheImagesInItsOwnFolder() =
        runTest {
            TestWorkspace().use { ws ->
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                // New task keeps its text rule.
                assertEquals(
                    ActionResult.Refused("Write the first message."),
                    actions.createTask(NewTaskDraft("billing-api", " "), listOf(image())),
                )
                ws.clock.time += 1_000
                val done =
                    assertIs<ActionResult.Done>(
                        actions.createTask(
                            NewTaskDraft("billing-api", "Match this design"),
                            listOf(image("design.webp", "image/webp")),
                        ),
                    )
                assertTrue(Files.isRegularFile(ws.root.resolve("tasks/${done.task}/artifacts/pixel-9/design.webp")))
                ws.refresh()
                val created = model.thread(done.task).items.single { it.type == "task.created" }
                assertEquals(listOf("artifacts/pixel-9/design.webp"), created.attachments.map { it.path })
                assertEquals("AW-8", model.reload().task(done.task)!!.key)
            }
        }

    @Test
    fun anInboxAskHasTheImagesInTheInboxFolder() =
        runTest {
            TestWorkspace().use { ws ->
                ws.appendRaw("tasks/log/macbook-pro.jsonl", sourceLine)
                ws.appendRaw("tasks/log/ubuntu-01.jsonl", cardLine)
                ws.refresh()
                val model = ws.model(backgroundScope)
                model.reload()
                val actions = ws.actions(model)
                // The Inbox ask keeps its text rule.
                assertEquals(ActionResult.Refused("Write a question."), actions.askCard(card, "", listOf(image())))
                ws.clock.time += 1_000
                val bytes = png(300)
                assertIs<ActionResult.Done>(
                    actions.askCard(card, "Is this the error?", listOf(image("limit.jpg", "image/jpeg", bytes))),
                )
                assertContentEquals(bytes, ws.root.resolve("tasks/inbox/artifacts/pixel-9/limit.jpg").readBytes())
                ws.refresh()
                val ask =
                    model
                        .reload()
                        .cards
                        .single()
                        .chat
                        .single()
                assertEquals(
                    listOf(Attachment("artifacts/pixel-9/limit.jpg", 300, AttachmentRules.sha256(bytes), "image/jpeg")),
                    ask.attachments,
                )
                val row = ArtifactList.image(AttachmentWriter.INBOX, ask.attachments.single(), emptySet()) { null }
                assertEquals("inbox/artifacts/pixel-9/limit.jpg", row.request)
                assertEquals("tasks/inbox/artifacts/pixel-9/limit.jpg", row.file)
            }
        }

    @Test
    fun anImageOfAnotherDeviceIsRemoteUntilThePersonRequestsIt() {
        val image = Attachment("artifacts/macbook-pro/screen.png", 1200, "a".repeat(64), "image/png")
        assertEquals(ArtifactState.REMOTE, ArtifactList.image(AW7, image, emptySet()) { null }.state)
        val requested = setOf("$AW7/artifacts/macbook-pro/screen.png")
        assertEquals(ArtifactState.REQUESTED, ArtifactList.image(AW7, image, requested) { null }.state)
        assertEquals(ArtifactState.LOCAL, ArtifactList.image(AW7, image, requested) { 1200 }.state)
        // A file that is still arriving has another size.
        assertEquals(ArtifactState.REQUESTED, ArtifactList.image(AW7, image, requested) { 600 }.state)
    }

    @Test
    fun theRequestsFileTakesAnInboxImage() {
        val dir = Files.createTempDirectory("aw-requests-")
        try {
            val requests = ArtifactRequests(dir)
            assertTrue(requests.add("ws1", "inbox/artifacts/macbook-pro/limit.jpg"))
            assertTrue(!requests.add("ws1", "inbox/log/macbook-pro.jsonl"))
            assertTrue(!requests.add("ws1", "inbox/artifacts/../log/macbook-pro.jsonl"))
            assertEquals(listOf("inbox/artifacts/macbook-pro/limit.jpg"), requests.read("ws1"))
        } finally {
            dir.toFile().deleteRecursively()
        }
    }

    @Test
    fun theImageReadRefusesALinkAndALargeFile() {
        val root = Files.createTempDirectory("aw-images-")
        try {
            val dir = Files.createDirectories(root.resolve("tasks/$AW7/artifacts/macbook-pro"))
            Files.write(dir.resolve("screen.png"), png(10))
            val outside = Files.write(root.resolve("secret.png"), png(10))
            Files.createSymbolicLink(dir.resolve("link.png"), outside)
            Files.write(dir.resolve("big.png"), ByteArray(AttachmentRules.MAX_ATTACHMENT_BYTES.toInt() + 1))

            fun row(name: String) = ArtifactRow(AW7, "artifacts/macbook-pro/$name", name, null, ArtifactState.LOCAL)
            assertContentEquals(png(10), ImageFiles.read(root, row("screen.png")))
            assertNull(ImageFiles.read(root, row("link.png")))
            assertNull(ImageFiles.read(root, row("big.png")))
            assertNull(ImageFiles.read(root, row("missing.png")))
            // A linked folder on the way is refused too.
            val other = Files.createDirectories(root.resolve("other"))
            Files.write(other.resolve("x.png"), png(10))
            Files.createSymbolicLink(root.resolve("tasks/$AW7/artifacts/ubuntu-01"), other)
            val linked = ArtifactRow(AW7, "artifacts/ubuntu-01/x.png", "x.png", null, ArtifactState.LOCAL)
            assertNull(ImageFiles.read(root, linked))
        } finally {
            root.toFile().deleteRecursively()
        }
    }
}
