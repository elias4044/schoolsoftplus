# /api/flashcards/[deckId]/cards/[cardId]

Edit text, tags or starred status, schedule a review, or delete a card. Ownership and parent deck are checked transactionally. Send rating and expectedLastReview alone to schedule a review. A stale review returns 409. At least one side must contain text.

[Domain guide](../study-tools.md) | [Common validation and errors](../architecture.md) | [All routes](README.md)

Implementation: [app/api/flashcards/[deckId]/cards/[cardId]/route.ts](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/flashcards/%5BdeckId%5D/cards/%5BcardId%5D/route.ts#L1). Source SHA-256: `132437d67873ea61869b1ff75d6e462c989b2101a9bd78df85596fd3ace721fb`.

The following expressions are extracted from executable source. They are not example response values. Conditional branches, local variables, and upstream payloads retain their source names; consult the guide for their meaning. Shared wrapper errors and validation apply in addition to the branches shown here. Non-ASCII characters in excerpts are escaped. Source links follow main and can move after this snapshot.

## Dependencies

- [@/lib/flashcards](https://github.com/elias4044/schoolsoftplus/blob/main/lib/flashcards.ts#L1): `{ ratings, type Rating }`
- [@/app/api/lib/authenticatedUser](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/authenticatedUser.ts#L1): `{ getAuthenticatedUserId }`
- [@/app/api/lib/flashcardsDb](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/flashcardsDb.ts#L1): `{ deleteCard, updateCard }`
- [@/app/api/lib/routeValidation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/routeValidation.ts#L1): `{ assertDocumentId, readJsonObject, validateFields, withValidation, }`
- [@/app/api/lib/studyValidation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/studyValidation.ts#L1): `{ cardFields, reviewFields }`
- [@/app/api/lib/validation](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/lib/validation.ts#L1): `{ boolean, InputError, nullable, oneOf, timestamp }`

## PATCH /api/flashcards/[deckId]/cards/[cardId]

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/flashcards/%5BdeckId%5D/cards/%5BcardId%5D/route.ts#L15).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X PATCH \
  -H 'Content-Type: application/json' \
  --data '{"rating":"Good","expectedLastReview":null}' \
  'http://localhost:3000/api/flashcards/example-deck-id/cards/example-card-id'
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
NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
```


```ts
NextResponse.json({ error: 'Not found' }, { status: 404 })
```


```ts
NextResponse.json({ success: true, card })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.

## DELETE /api/flashcards/[deckId]/cards/[cardId]

[Handler source](https://github.com/elias4044/schoolsoftplus/blob/main/app/api/flashcards/%5BdeckId%5D/cards/%5BcardId%5D/route.ts#L75).

### Example request

Use a valid cookie jar from the documented login flow for protected operations. Placeholder resource IDs must be replaced. Public operations ignore an unrelated jar. WebAuthn and OAuth placeholders describe structure and require a real ceremony. Custom-proxy write examples require a real supported upstream path. These examples have not been sent to external services.

```sh
curl -i -b cookies.txt -c cookies.txt -X DELETE \
  'http://localhost:3000/api/flashcards/example-deck-id/cards/example-card-id'
```

### Source contract

#### Request reads

No request headers, query values, cookies, or body reader is called directly in this handler. Authentication helpers can still read cookies.

#### Parsed body and local type

No direct body declaration. See shared helpers for delegated parsing.

#### Response branches


```ts
NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
```


```ts
NextResponse.json({ error: 'Not found' }, { status: 404 })
```


```ts
NextResponse.json({ success: true })
```


#### Cookie writes

No direct cookie writes. Shared authentication/wrapper helpers can still set recovered session cookies.

#### Direct upstream calls

No direct upstream call in this handler. Imported/local helpers may perform network or database work.
