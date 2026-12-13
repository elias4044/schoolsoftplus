# /api/schedule/ical

Manage the signed-in student's single SchoolSoft calendar subscription. Only an explicit POST after confirmed 204 responses can create a link. Use GET with download=1 and id to download a calendar snapshot. GET and PUT with resource=settings manage included categories.

[Domain guide](../schoolsoft-data.md) | [Common validation and errors](../architecture.md) | [All routes](README.md)

Implementation: [app/api/schedule/ical/route.ts](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L1). Source SHA-256: `8772df6d077f009f782e8ead8e42240b5515fecffa3f560d63e2a9403c05d200`.

The following expressions are extracted from executable source. They are not example response values. Conditional branches, local variables, and upstream payloads retain their source names; consult the guide for their meaning. Shared wrapper errors and validation apply in addition to the branches shown here. Non-ASCII characters in excerpts are escaped. Source links follow main and can move after this snapshot.

## Dependencies

- [@/lib/calendar-export](https://github.com/elias4044/schoolsoftplus/blob/main/lib/calendar-export.ts#L1): `{ categories, type CalendarSettings, type Subscription }`
- [@/app/api/lib/firebaseAdmin](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/firebaseAdmin.ts#L1): `{ getDb }`
- [@/app/api/lib/routeValidation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/routeValidation.ts#L1): `{ InputError, isObject, readJsonObject, withValidation, }`
- [@/app/api/lib/schoolsoft](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/schoolsoft.ts#L1): `{ createSchoolsoftClient, requireSession }`

## GET /api/schedule/ical

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L155).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X GET \
  'http://localhost:3000/api/schedule/ical'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches

Response construction is delegated to a local helper; see the local-helper section below.

#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.

## POST /api/schedule/ical

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L156).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X POST \
  -H 'Content-Type: application/json' \
  --data '{"confirm":true}' \
  'http://localhost:3000/api/schedule/ical'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches

Response construction is delegated to a local helper; see the local-helper section below.

#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.

## PUT /api/schedule/ical

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L157).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X PUT \
  -H 'Content-Type: application/json' \
  --data '{"id":123,"description":"School calendar"}' \
  'http://localhost:3000/api/schedule/ical'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches

Response construction is delegated to a local helper; see the local-helper section below.

#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.

## DELETE /api/schedule/ical

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L158).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X DELETE \
  -H 'Content-Type: application/json' \
  --data '{"id":123}' \
  'http://localhost:3000/api/schedule/ical'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches

Response construction is delegated to a local helper; see the local-helper section below.

#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.

## Local helper behavior

The route also uses these local functions. Imported persistence and authentication behavior is described in the domain guide.

### settings

[Implementation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L19).

#### Response branches

No direct HTTP response; this helper transforms or fetches data.

#### Upstream calls

No direct upstream call.

### handle

[Implementation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ical/route.ts#L31).

#### Response branches


```ts
NextResponse.json({ settings: existing })
```


```ts
NextResponse.json({ settings: settings(response.data) })
```


```ts
NextResponse.json({ subscription: link })
```


```ts
new NextResponse(feed.data, {
        headers: {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="SchoolSoft.ics"',
          'Cache-Control': 'private, no-store',
        },
      })
```


```ts
NextResponse.json({ subscription: existing })
```


```ts
NextResponse.json({ subscription: created }, { status: 201 })
```


```ts
NextResponse.json({ subscription: null })
```


```ts
NextResponse.json({ subscription: parseLink(updated.data) })
```


#### Upstream calls


```ts
api.get(subscriptions, options)
```


```ts
api.get(settingsPath, options)
```


```ts
api.get(new URL(link.url).pathname.slice(school.length + 1), {
        responseType: 'text',
        headers: { Accept: 'text/calendar' },
      })
```


```ts
api.post(subscriptions, undefined, options)
```
