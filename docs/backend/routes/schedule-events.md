# /api/schedule/events

Read the student's ISO week, create a personal event or edit one with PUT and eventId. Include eventSeries for weekly recurrence. GET with eventId and PUT with details use private SchoolSoft+ storage. DELETE with eventId removes the SchoolSoft event before clearing its private details.

[Domain guide](../schoolsoft-data.md) | [Common validation and errors](../architecture.md) | [All routes](README.md)

Implementation: [app/api/schedule/events/route.ts](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/events/route.ts#L1). Source SHA-256: `224026b98b234ab34dc9bcfef0c3253867cda8a212c33c5cf4b84ef256f9f222`.

The following expressions are extracted from executable source. They are not example response values. Conditional branches, local variables, and upstream payloads retain their source names; consult the guide for their meaning. Shared wrapper errors and validation apply in addition to the branches shown here. Non-ASCII characters in excerpts are escaped. Source links follow main and can move after this snapshot.

## Dependencies

- [@/lib/schedule-calendar](https://github.com/elias4044/schoolsoftplus/blob/main/lib/schedule-calendar.ts#L1): `{ schoolCalendarItem }`
- [@/lib/schedule-utils](https://github.com/elias4044/schoolsoftplus/blob/main/lib/schedule-utils.ts#L1): `{ isoWeek }`
- [@/app/api/lib/apiError](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/apiError.ts#L1): `{ handleApiError }`
- [@/app/api/lib/routeValidation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/routeValidation.ts#L1): `{ InputError, readJsonObject, withValidation }`
- [@/app/api/lib/schoolsoft](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/schoolsoft.ts#L1): `{ createSchoolsoftClient, requireSession }`
- [@/app/api/lib/subjectHtml](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/subjectHtml.ts#L1): `{ cleanSubjectContent }`

## GET /api/schedule/events

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/events/route.ts#L14).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X GET \
  'http://localhost:3000/api/schedule/events?year=2026&week=50'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches


```ts
NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 })
```


```ts
NextResponse.json({
      success: true,
      details: snapshot.exists ? parseDetails(snapshot.data()) : null,
    })
```


```ts
NextResponse.json({ success: true, events: cleanSubjectContent(events) })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls


```ts
api.get(calendar + '/year/' + Number(year) + '/week/' + Number(week), {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    })
```


## POST /api/schedule/events

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/events/route.ts#L45).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X POST \
  -H 'Content-Type: application/json' \
  --data '{"name":"Study time","fromdate":"2026-11-29 19:45","todate":"2026-11-29 20:15","allday":0,"description":"<p>Review <strong>chapter 4</strong></p>"}' \
  'http://localhost:3000/api/schedule/events'
```

### Source contract

#### Request reads


```ts
req.headers.get('content-type')
```


```ts
readJsonObject(req)
```


#### Parsed body and local type


```ts
const event = eventPayload(await readJsonObject(req));
```


#### Response branches


```ts
NextResponse.json(
      { success: false, error: 'Expected application/json.' },
      { status: 415 }
    )
```


```ts
NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 })
```


```ts
NextResponse.json(
      { success: true, event: cleanSubjectContent(response.data) },
      { status: 201 }
    )
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls


```ts
api.post(calendar, event, {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    })
```


## PUT /api/schedule/events

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/events/route.ts#L78).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X PUT \
  -H 'Content-Type: application/json' \
  --data '{"eventId":123,"details":{"location":"Library","notes":"Bring textbook","tasks":[],"links":[]}}' \
  'http://localhost:3000/api/schedule/events'
```

### Source contract

#### Request reads


```ts
readJsonObject(req)
```


#### Parsed body and local type


```ts
const body = await readJsonObject(req);
```


#### Response branches


```ts
NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 })
```


```ts
NextResponse.json({
        success: true,
        // An empty PUT response still represents a saved event. Normalize it like a weekly read.
        event: cleanSubjectContent({
          eventId: body.eventId,
          name: payload.name,
          startDate: payload.fromdate.replace(' ', 'T'),
          endDate: payload.todate.replace(' ', 'T'),
          description: payload.description,
          allDay: !!payload.allday,
          category: 'privateEvent',
          editable: true,
          eventSeries:
            body.preserveSeriesDay || payload.eventSeries.weekInterval ? payload.eventSeries : null,
          ...(response.data?.eventId ? response.data : {}),
        }),
      })
```


```ts
NextResponse.json({ success: true, details })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls


```ts
api.get(
          calendar + '/year/' + anchor.getUTCFullYear() + '/week/' + week,
          {
            headers: { Cookie: session.cookieString, Accept: 'application/json' },
            responseType: 'json',
          }
        )
```


## DELETE /api/schedule/events

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/events/route.ts#L160).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X DELETE \
  -H 'Content-Type: application/json' \
  --data '{"eventId":123}' \
  'http://localhost:3000/api/schedule/events'
```

### Source contract

#### Request reads


```ts
req.headers.get('content-type')
```


```ts
readJsonObject(req)
```


#### Parsed body and local type


```ts
const { eventId } = await readJsonObject(req);
```


#### Response branches


```ts
NextResponse.json({ success: true, detailsCleared: false })
```


```ts
NextResponse.json({ success: true, detailsCleared: true })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.
