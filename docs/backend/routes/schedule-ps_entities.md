# /api/schedule/ps_entities

Fetch the signed-in student's subject-room calendar entities, including categories, dates and sanitized HTML descriptions.

[Domain guide](../schoolsoft-data.md) | [Common validation and errors](../architecture.md) | [All routes](README.md)

Implementation: [app/api/schedule/ps_entities/route.ts](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ps_entities/route.ts#L1). Source SHA-256: `63af7e8253cff437241cb133e6bd1ae19edc167ff2fe60f2abeff02b2fc16af4`.

The following expressions are extracted from executable source. They are not example response values. Conditional branches, local variables, and upstream payloads retain their source names; consult the guide for their meaning. Shared wrapper errors and validation apply in addition to the branches shown here. Non-ASCII characters in excerpts are escaped. Source links follow main and can move after this snapshot.

## Dependencies

- [@/app/api/lib/apiError](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/apiError.ts#L1): `{ handleApiError }`
- [@/app/api/lib/routeValidation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/routeValidation.ts#L1): `{ withValidation }`
- [@/app/api/lib/schoolsoft](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/schoolsoft.ts#L1): `{ createSchoolsoftClient, requireSession }`
- [@/app/api/lib/subjectHtml](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/subjectHtml.ts#L1): `{ cleanSubjectContent }`

## GET /api/schedule/ps_entities

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/schedule/ps_entities/route.ts#L8).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X GET \
  'http://localhost:3000/api/schedule/ps_entities'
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
NextResponse.json({ success: true, ps_entities: cleanSubjectContent(response.data) })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls


```ts
api.get('/rest-api/student/calendar/subject_room/ps_entities', {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    })
```
