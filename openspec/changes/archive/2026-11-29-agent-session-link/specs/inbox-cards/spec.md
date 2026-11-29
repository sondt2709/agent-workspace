## MODIFIED Requirements

### Requirement: Phone Inbox
The phone Inbox SHALL show the same rows, filter and sort as the desktop, from the rule `cardRows` tested against `contracts/fixtures/inbox/cards.json`. A tap SHALL open the card as its own screen with the same parts and actions as the desktop dialog. The bottom bar badge SHALL show the number of unread open cards. The phone has no Sources screen, so the Inbox header SHALL show one row "Session stopped: <topic>: <cause>" with "Resume session" for each topic whose session stopped by itself (health state `crashed` of the collecting device). "Resume session" SHALL write the person event `inbox.session_requested {source, topic, request, action: "resume"}` to the phone's own log. The phone SHALL have no Start or Stop of a topic.

#### Scenario: Reply from the phone
- **WHEN** the person taps "Reply…" and "Send" on a question card on the Pixel 9 while the laptop is closed and ubuntu-01 collects
- **THEN** ubuntu-01 posts the reply, and the phone shows "Sent" after the next sync

#### Scenario: Resume a topic session from the phone
- **WHEN** the session of Billing on ubuntu-01 stopped by itself with the cause "The agent process of the session exited", and the person taps "Resume session" in the Inbox header on the Pixel 9
- **THEN** the phone log has `inbox.session_requested {topic: billing, action: resume}`, ubuntu-01 opens the session once, and the row goes away when the health of ubuntu-01 shows Running
