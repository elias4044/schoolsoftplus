# SchoolSoft data routes

These routes use the verified session described in [architecture](architecture.md). The SchoolSoft client fixes the origin and school path, sends cookies or a SchoolSoft access token, and bounds individual upstream requests. Aggregations can make several sequential or parallel requests, so an eight-second per-request timeout is not an eight-second total response guarantee.

## Assignments and planning

`GET /api/assignments/week?week=44&year=2026` requires both query fields. It forwards to `/rest-api/student/ps/assignments/start-page?week=44&year=2026` and returns `{success:true,data:upstreamPayload}`. It increments the assignment-fetch counter on success. It does not store assignments in Firestore.

`GET /api/assignment/[id]` defaults to assignment mode. Only `type=planning` switches branches; other strings still use assignment mode.

In assignment mode it fetches `/rest-api/student/ps/assignments/{id}/view`, then requests sections, connected plannings, assessment, and available assessment-grid columns in parallel. Each `GRADECRITERIA` section triggers a selected-criteria request using `typeId`, falling back to section ID. The returned `assignment` contains numeric ID, title, subtitle, description, status, dates/times, subject metadata, submission/result statuses, and the full `_raw` view. Arrays default to empty; assessment is normalized to review, teacher/student comments, `partialMoments`, and `assessedCriteriaTabs`.

In planning mode it loads `/plannings/{id}/planning_parts/tabs`, uses only the first tab, and fetches its view and sections. Empty tabs or absent view produce 404. The response keeps the same envelope but returns the planning view without assignment normalization, empty connected plannings, empty assessment, and empty grading arrays.

```js
const item = await fetch('/api/assignment/12345').then((r) => r.json());
console.log(item.assignment.title, item.assessment.teacherComment);
const planning = await fetch('/api/assignment/12345?type=planning').then((r) => r.json());
```

The `safeFetch` helper in this route only absorbs upstream 403/404 as null. Other errors can fail the entire aggregation. The comment suggesting every sub-request is nonfatal is broader than the implementation.

## Subjects and grade scans

| Route                               | Work and response                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/subjects`                 | Fetch `/subjectroom/all`; for every activity fetch entities, unread count, and teachers in parallel. Return `{success,subjects}`. Each entity gains `entityType`, chosen from whether `planningId` is truthy. A failure within one subject's enrichment gives that subject empty entities/teachers and unread zero. Failure of the initial list fails the route.                                                                                                                                                                    |
| `GET /api/subjects/[id]`            | Fetch room view, examinations with `activityId`, submissions with `activityId`, and table rows in parallel. Return `{success,subject,overview:{examinations,submissions},assignments}`. A failed core component fails the whole route. With `?includeAssessment=true`, optionally fetch `/holistic_assessment/rows` and resolve a unique normalized subject name or shared assignment/activity IDs. Add `assessmentLink`, published `assessmentSummary`, and `subject.holisticAssessmentId`; failed discovery preserves coursework. |
| `GET /api/subjects/[id]/assessment` | Require a separate positive `holisticId` query value, then fetch cookie-auth attendance, assessed assignments, criteria, and criteria overview independently. Return per-resource available/unavailable/error states, sanitize rich text, and propagate expired authentication. See [subject assessment API](../subject-assessment-api.md).                                                                                                                                                                                         |
| `GET /api/subjects/results_all`     | Fetch `/subjectroom/results/grid/rows`, return `{success,rows}` without local row normalization.                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/subjects/[id]/grades`    | Scan assessments from subject table rows. No request body is required. Return `{success,scanned,total,skipped,grades}` without saving a tracker.                                                                                                                                                                                                                                                                                                                                                                                    |

The scan selects reported assignment rows plus expired, not-yet-reported assignment rows. Reported rows skip the view request. Expired candidates must have a view whose result status is `REPORTED`. It fetches assessments in batches of four, skips unusable rows, and returns only rows with a derived grade. Table 403/404 becomes an empty list. Optional scan fetches absorb 400, 403, 404, and upstream 5xx; per-item exceptions are also skipped.

An explicit letter parsed from review wins and is marked `confirmed` with source `review`. Otherwise shared inference uses criteria if tabs exist; it does not fall back to points just because those tabs contain no usable levels. Criteria levels below 7 are discarded; effective level is `0.65 * minimum + 0.35 * average`, mapped at 10.5/9.5/8.5/7.5/7 to A/B/C/D/E. Points map at 95/85/70/50/40 percent. Inferred results are `estimated`. These are application estimates, not final SchoolSoft grades.

```js
const scanResponse = await fetch('/api/subjects/120/grades', { method: 'POST' });
const scan = await scanResponse.json();
// Saving is a separate request. Pass the scan results explicitly.
await fetch('/api/grade-tracker/120', {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ scanned: scan.grades, subjectName: 'Mathematics' }),
});
```

## Schedule, lunch, and legacy start page

`GET /api/schedule?week=44` returns the student's personal lessons. Pass a `classId` from `GET /api/schedule/classes` to fetch the class timetable. If the week is omitted, the API uses the server's current ISO week. The upstream lesson URLs support week numbers only. The response is `{success:true,schedule,week}`, sorted by start time and deduplicated by event ID so parallel lessons remain visible.

`GET /api/schedule/classes` returns `{success:true,classes}` with the signed-in account's available class options. Each option has a string `id`, a `label` and a nullable `groupBy`.

`GET /api/schedule/events?year=2026&week=50` reads the student's ISO week from `/rest-api/student/calendar/event/year/2026/week/50`. `POST /api/schedule/events` sends a personal event to SchoolSoft with local wall times, numeric allday, sanitized HTML, an optional weekly eventSeries and userType student. Both fromdate/todate and startDate/endDate are accepted. Success returns HTTP 201 and `{success:true,event}`.

`GET /api/schedule/events?eventId=123` returns the active account's private details or null. `PUT /api/schedule/events` replaces location, notes, tasks and links for that event in Firestore. Sending empty strings and arrays clears the record. These fields are never sent to SchoolSoft.

For weekly repeats, send eventSeries with weekInterval, seven lowercase weekday booleans, id (empty for new series), and ISO start and end instants for local midnight in Stockholm. PUT with eventId and event fields updates the upstream event at /rest-api/student/calendar/event/{eventId}. PUT with details remains private.

DELETE /api/schedule/events accepts a JSON object with eventId. It calls SchoolSoft first. A failed upstream deletion leaves private details untouched. A successful response with detailsCleared false means private cleanup failed. Do not retry the upstream deletion for that case. The editor uses preserveSeriesDay (YYYY-MM-DD) for unrecognized repeat patterns so the server can retrieve the original series from the corresponding week before editing.

### Calendar export

GET /api/schedule/ical returns the existing subscription or null for HTTP 204. POST with {"confirm":true} reuses a known link. Creation requires two explicit 204 reads and an atomic Firestore reservation per school and user. A timeout after POST leaves the reservation in place to prevent duplicate creation. Do not retry upstream POST requests automatically. The link is a private credential and is never stored in the reservation.

PUT with id and description renames the current subscription. Use the returned URL because it can change. DELETE with id removes the current subscription and releases the reservation only after a confirmed 204. GET with download=1 and id downloads the existing link as SchoolSoft.ics without accepting a client-supplied feed URL.

GET /api/schedule/ical?resource=settings returns the current settings. PUT to the same address with the settings ID and all seven booleans updates lessons, events, bookings, assignments, planning, lunch and leave/pickup.

`GET /api/schedule/ps_entities` returns `{success:true,ps_entities}` with the signed-in student's subject-room calendar entries. The API sanitizes rich descriptions before display.

`GET /api/dashboard?resource=assignments` uses the current school week by default. The schedule can request a different week using an inclusive range of up to seven dates with `from_date` and `to_date` in `YYYY-MM-DD` format.

`GET /api/lunch?week=44` requires week, calls `/rest-api/lunchmenu/week/44`, returns `{success:true,data}`, and increments lunch fetches. Meal fields remain the upstream contract.

`GET /api/startpage` downloads `/jsp/student/right_student_startpage.jsp`, decodes ISO-8859-1, and parses homework and tests. Homework contains `dateAndSubject`, `title`, and a string array `content`; tests contain `title`, `description`, and an optional source `link`. Response: `{success:true,data:{homework,tests}}`. These are parser results from legacy markup, not the modern assignment aggregate.

## News

`GET /api/news?orgid=18` requires both a verified browser session and a SchoolSoft token. Organization defaults to the verified session organization. It requests `/eva/api/v2/student/{verifiedUserId}/schools/{orgId}/news` and returns the raw upstream JSON directly, usually an array. There is no `success` wrapper, and list descriptions are not sanitized by this handler.

`GET /api/news/[id]?orgid=18` has the same AuthV2 requirement, requests the corresponding EVA detail URL, and returns the upstream object with both `description` and `descriptionHtml` replaced by sanitized HTML. Other upstream fields, including attachments, remain. The transformation:

- Converts a supported subset of square-bracket SchoolSoft markup to HTML.
- Allows paragraphs/divs, basic emphasis/spans, lists, links, images, and line breaks.
- Converts supported inline span styles to a fixed set of formatting classes; arbitrary CSS is discarded.
- Restricts link schemes to HTTP, HTTPS, and mailto.
- Rewrites `showFileImage.jsp?fileid=...` images only when the file ID matches an IMAGE attachment on this article. Other image sources lose their source.

Rewritten images use `/api/file?id=...&type=image&responseType=redirect`. Despite that parameter value, the current file route streams bytes; it only treats `responseType=url` specially. The detail route does not increment the legacy news counter.

`GET /api/news/legacy` works with classic cookies. It parses the legacy start page's news table into `{id,title,preview}` and returns `{success:true,data:[...]}`. IDs come from `requestid` in links and may be null. It increments news fetches. It is not a fallback performed automatically by `/api/news`.

`GET /api/news/pfp?id=3020` accepts a digits-only teacher ID, requests `/jsp/student/pictureFile.jsp?teacherId=3020`, and returns binary data with upstream content type and cache control, falling back to JPEG and private/no-store. The correct URL is a query parameter, not `/api/news/id=3020`.

## Files

`GET /api/file?id=123` requires a verified session with a SchoolSoft token. It requests `/eva/api/v1/resource/attachment/{encodedId}` and expects 303 plus Location. An upstream 404 returns 404; unexpected status or destination becomes 502. The destination must be HTTPS without embedded credentials.

With `responseType=url`, it returns `{url}`. Otherwise it downloads the destination with a ten-second timeout and redirects disabled. Only a destination on `https://sms.schoolsoft.se` within the current school's path receives the Bearer token. Other HTTPS destinations receive no token.

The result is a stream with private/no-store, nosniff, and a restrictive sandbox CSP. Recognized raster image types can display inline; other types receive `Content-Disposition: attachment`. The `type` query parameter is ignored. There is no file-upload counterpart to SchoolSoft here.

```sh
curl -b cookies.txt 'http://localhost:3000/api/file?id=123&responseType=url'
curl -b cookies.txt 'http://localhost:3000/api/file?id=123' -o attachment.bin
```

## People and school discovery

`GET /api/people/class` parses the first table under `.h2_container` on `right_student_class.jsp`. Each left/right student cell can yield `{name,email,address}`. Missing email/address becomes null and address line breaks become newlines. It returns `{success,students}`.

`GET /api/people/staff` parses `right_student_staff.jsp` into named sections and a flat `staff` list. Members contain name, firstName, lastName, roles, workphone, email, contactInfo, and pictureUrl. First names are formed by removing the bold surname from the full cell text. Roles split on line breaks. The flat list deduplicates by email, falling back to name; section lists retain their own entries. Relative picture URLs are prefixed with the school's base URL.

`GET /api/schools` is public. It fetches SchoolSoft's internal login school list, extracts the first evaUrl path segment as ID, trims names, drops entries without a slug, and sorts with Swedish locale. Response: `{success:true,schools:[{name,id}]}`. Fresh success has public cache headers and a one-hour process cache. On fetch failure, a prior cached result is returned with `stale:true`; without a cached result it returns 502.

## Custom SchoolSoft proxy

`/api/custom` exports GET, POST, PUT, and DELETE. The required `x-url` header must be a relative path beginning `rest-api/` or `eva/api/`, use the allowed character set, and avoid traversal, absolute URL, or encoded CR/LF patterns. The client is fixed to the verified session's school. This is not an arbitrary-host proxy.

It forwards browser SchoolSoft cookies, uses JSON response mode, and wraps upstream data as `{success:true,data}` while preserving the upstream success status. Non-GET requests with bodies use the shared bounded JSON-object reader. It does not automatically add AuthV2 Bearer headers. Errors use `handleApiError`.

```js
const result = await fetch('/api/custom', {
  headers: { 'x-url': 'rest-api/student/ps/subjectroom/all' },
}).then((r) => r.json());
```

See [the route reference](routes/README.md) for exact request reads and response branches.
