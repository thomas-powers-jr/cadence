---
"@thomas-powers-jr/cadence-core": minor
---

`@anthropic-ai/sdk`, the client behind the `anthropic` provider of the review agents and `cadence activate`'s key check, moves from `^0.116.0` to `^1.22.0`. What changes on the wire for every real `anthropic` review:

- **API version.** Requests send `anthropic-version: 2026-10-21` instead of `2023-06-01`. Under that version the API rejects `temperature`, `top_p` and `top_k`, documents in assistant messages, and citations in user messages; the `anthropic` provider sends none of them.
- **Auth header.** The API key is sent as `Authorization: Bearer <key>` instead of `X-Api-Key: <key>`. The Anthropic API accepts both, but a gateway or proxy you route reviews through with `ANTHROPIC_BASE_URL` must accept `Authorization`.
- **Error text.** An `anthropic` provider's API error can now also carry the error code, request ID, request path and error type, when present, after its `(<status>)` prefix.

The SDK now also depends on `@opentelemetry/api`, so installing `cadence-core` adds that one package; the SDK creates tracing spans only when the host app has registered an OpenTelemetry tracer provider. The SDK's license moves from MIT to Apache-2.0. Phase 378; rec-20261216-003; supersedes Dependabot #476.
