package com.agentworkspace.control

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The value of "No project" in a project filter (`NO_PROJECT` of shared/client inbox.ts). */
const val NO_PROJECT = "none"

/**
 * The project filter of Tasks and the Inbox (openspec nav-tasks-needs-you), the rules of
 * shared/client inbox.ts, tested with `contracts/fixtures/filters/projects.json`.
 */
object ProjectFilter {
    /** The items of the selected projects. An empty selection keeps all; `none` selects no project. */
    fun <T> filter(
        items: List<T>,
        selected: List<String>,
        projectOf: (T) -> String?,
    ): List<T> = if (selected.isEmpty()) items else items.filter { (projectOf(it) ?: NO_PROJECT) in selected }

    /** The text of the chip: "Project", 1 or 2 names, or "<n> projects". */
    fun label(
        selected: List<String>,
        nameOf: (String) -> String,
    ): String {
        if (selected.isEmpty()) return "Project"
        val names = selected.map { if (it == NO_PROJECT) "No project" else nameOf(it) }
        return if (names.size <= 2) names.joinToString(", ") else "${names.size} projects"
    }

    /** The rows of the list for a search text: "No project" first, then by name. */
    fun rows(
        projects: List<Pair<String, String>>,
        search: String,
        allowNone: Boolean,
    ): List<Pair<String, String>> {
        val text = search.trim().lowercase()
        val rows =
            (if (allowNone) listOf(NO_PROJECT to "No project") else emptyList()) +
                // By the lower-case name, then by the name, by UTF-16 code unit: the order of the desktop.
                projects.sortedWith(compareBy({ it.second.lowercase() }, { it.second }))
        return if (text.isEmpty()) rows else rows.filter { it.second.lowercase().contains(text) }
    }
}

/** One row of the topic filter: the id, the name and the unread open cards of the topic. */
data class TopicRow(
    val id: String,
    val name: String,
    val unread: Int,
)

/**
 * The topics of the Inbox (openspec inbox-topic-agent): the names from `source.configured`, and the
 * rows of the topic filter, as the desktop TopicFilter.
 */
object InboxTopics {
    /** The name of each topic of the sources, by its id. */
    fun names(sources: List<JsonObject>): Map<String, String> =
        sources
            .flatMap { (it["topics"] as? JsonArray).orEmpty() }
            .mapNotNull { it as? JsonObject }
            .mapNotNull { topic ->
                val id = (topic["id"] as? JsonPrimitive)?.contentOrNull ?: return@mapNotNull null
                id to ((topic["name"] as? JsonPrimitive)?.contentOrNull ?: id)
            }.toMap()

    /** The topics of the sources, each deleted topic that has a card, then "No topic" when a card has none. */
    fun rows(snapshot: WorkspaceSnapshot): List<TopicRow> {
        val names = names(snapshot.sources)
        val unread = InboxCards.topicUnread(snapshot.cards)
        val deleted =
            snapshot.cards
                .mapNotNull { it.topic }
                .filter { it !in names }
                .distinct()
                .sorted()
        val rows =
            names.entries.map { it.key to it.value } +
                deleted.map { it to it } +
                (if (snapshot.cards.any { it.topic == null }) listOf(NO_PROJECT to "No topic") else emptyList())
        return rows.map { (id, name) -> TopicRow(id, name, unread[id] ?: 0) }
    }

    /** The text of the chip: "Topic", 1 or 2 names, or "<n> topics". */
    fun label(
        selected: List<String>,
        rows: List<TopicRow>,
    ): String {
        if (selected.isEmpty()) return "Topic"
        val names = selected.map { id -> rows.firstOrNull { it.id == id }?.name ?: id }
        return if (names.size <= 2) names.joinToString(", ") else "${names.size} topics"
    }
}

/** One original message of a card. */
data class CardMessage(
    val id: String,
    val author: String,
    val at: String,
    val text: String,
    val url: String?,
    val quote: String?,
)

/** An ask, an answer or a task line of a card. */
data class CardChat(
    val kind: String,
    val id: String,
    val text: String,
    val answered: Boolean?,
    /** The images of an ask, paths in `tasks/inbox/` (openspec image-attachments). */
    val attachments: List<Attachment> = emptyList(),
)

/** A reply of the person and its state (`requested`, `sent`, `failed`). */
data class CardReply(
    val reply: String,
    val text: String,
    val state: String,
    val url: String?,
    val error: String?,
)

/** The reason of an invalid card, and the card that replaces it. */
data class CardInvalid(
    val reason: String,
    val replacedBy: String?,
)

/** A card of the Inbox (`CardView` of shared/core), read from the index of the phone. */
data class InboxCard(
    val card: String,
    val source: String,
    val conversationId: String,
    val conversationName: String,
    val thread: String?,
    val project: String?,
    val category: String,
    val urgency: String,
    val title: String,
    val summary: String,
    val taskTitle: String?,
    val taskProject: String?,
    val taskFirstMessage: String?,
    val answer: String?,
    val answerFrom: String?,
    val messages: List<CardMessage>,
    val lastMessageAt: String,
    val read: Boolean,
    val done: Boolean,
    val chat: List<CardChat> = emptyList(),
    val replies: List<CardReply> = emptyList(),
    val tasks: List<String> = emptyList(),
    /** The topic id, or null for a card of an older version (openspec inbox-topic-agent). */
    val topic: String? = null,
    /** Why the agent marked the card invalid, or null for a valid card. */
    val invalid: CardInvalid? = null,
) {
    companion object {
        private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull

        /** A required text field: the merge always writes it. */
        private fun JsonObject.req(key: String): String = str(key) ?: error("The card view has no $key")

        private fun JsonObject.flag(key: String): Boolean = (this[key] as? JsonPrimitive)?.booleanOrNull ?: false

        private fun JsonObject.list(key: String): List<JsonObject> =
            (this[key] as? JsonArray)?.map { it.jsonObject }.orEmpty()

        /** A card from its view JSON (the zod output of the merge). */
        fun of(json: JsonObject): InboxCard {
            val conversation = json.getValue("conversation").jsonObject
            val task = json["task"] as? JsonObject
            val answer = json["answer"] as? JsonObject
            return InboxCard(
                card = json.req("card"),
                source = json.req("source"),
                conversationId = conversation.req("id"),
                conversationName = conversation.req("name"),
                thread = json.str("thread"),
                project = json.str("project"),
                category = json.req("category"),
                urgency = json.str("urgency") ?: "normal",
                title = json.req("title"),
                summary = json.str("summary").orEmpty(),
                taskTitle = task?.str("title"),
                taskProject = task?.str("project"),
                taskFirstMessage = task?.str("first_message"),
                answer = answer?.str("text"),
                answerFrom = answer?.str("from"),
                messages =
                    json.list("messages").map {
                        CardMessage(
                            it.req("id"),
                            it.req("author"),
                            it.req("at"),
                            it.req("text"),
                            it.str("url"),
                            it.str("quote"),
                        )
                    },
                lastMessageAt = json.req("last_message_at"),
                read = json.flag("read"),
                done = json.flag("done"),
                chat =
                    json.list("chat").map {
                        CardChat(
                            it.req("kind"),
                            it.req("id"),
                            it.str("text").orEmpty(),
                            (it["answered"] as? JsonPrimitive)?.booleanOrNull,
                            Attachment.listOf(it),
                        )
                    },
                replies =
                    json.list("replies").map {
                        CardReply(
                            it.req("reply"),
                            it.req("text"),
                            it.req("state"),
                            it.str("url"),
                            it.str("error"),
                        )
                    },
                tasks = (json["tasks"] as? JsonArray)?.map { it.jsonPrimitive.content }.orEmpty(),
                topic = json.str("topic"),
                invalid = invalidOf(json),
            )
        }

        private fun invalidOf(json: JsonObject): CardInvalid? =
            (json["invalid"] as? JsonObject)?.let {
                CardInvalid(it.str("reason").orEmpty(), it.str("replaced_by"))
            }
    }
}

/** The filter of the Inbox list: category, projects, topics, unread, done, invalid, sort. */
data class CardFilter(
    val category: String = "all",
    val projects: List<String> = emptyList(),
    val unread: Boolean = false,
    val done: Boolean = false,
    val sort: String = "urgency",
    val topics: List<String> = emptyList(),
    val invalid: Boolean = false,
)

/**
 * The rows and the counts of the Inbox (spec inbox-cards "Phone Inbox"), the rules of shared/client
 * inbox.ts, tested with `contracts/fixtures/inbox/cards.json`.
 */
object InboxCards {
    private val rank = mapOf("high" to 0, "normal" to 1, "low" to 2)

    private val newest =
        Comparator<InboxCard> { a, b ->
            if (a.lastMessageAt !=
                b.lastMessageAt
            ) {
                -a.lastMessageAt.compareTo(b.lastMessageAt)
            } else {
                a.card.compareTo(b.card)
            }
        }

    fun rows(
        cards: List<InboxCard>,
        filter: CardFilter,
    ): List<InboxCard> {
        var rows = cards.filter { if (it.invalid != null) filter.invalid else filter.done || !it.done }
        rows = ProjectFilter.filter(rows, filter.projects) { it.project }
        rows = ProjectFilter.filter(rows, filter.topics) { it.topic }
        if (filter.category != "all") rows = rows.filter { it.category == filter.category }
        if (filter.unread) rows = rows.filter { !it.read }
        val order =
            if (filter.sort == "urgency") {
                compareBy<InboxCard> { rank[it.urgency] ?: 1 }.then(newest)
            } else {
                newest
            }
        return rows.sortedWith(order)
    }

    /** The open cards: valid and not done. Each count of the Inbox uses them. */
    private fun open(cards: List<InboxCard>): List<InboxCard> = cards.filter { !it.done && it.invalid == null }

    /** The number of unread open cards of each topic; `none` for the cards with no topic. */
    fun topicUnread(cards: List<InboxCard>): Map<String, Int> =
        open(cards).filter { !it.read }.groupingBy { it.topic ?: NO_PROJECT }.eachCount()

    /** The open cards of each category, and the unread open cards. */
    fun counts(cards: List<InboxCard>): Map<String, Int> {
        val open = open(cards)
        return mapOf(
            "action" to open.count { it.category == "action" },
            "question" to open.count { it.category == "question" },
            "info" to open.count { it.category == "info" },
            "unread" to open.count { !it.read },
        )
    }

    /** The cards of an index view (`view/inbox`), or none. */
    fun fromView(view: JsonObject?): List<InboxCard> =
        (view?.get("cards") as? JsonArray)?.map { InboxCard.of(it.jsonObject) }.orEmpty()
}
