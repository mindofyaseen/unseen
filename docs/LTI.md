# Add Unseen to a course platform (LTI 1.3)

Unseen can be added to Moodle, Canvas, Blackboard, Schoology, Brightspace or any platform that
supports LTI 1.3 as an external tool. A student then opens an Unseen lesson from the course page in
one click. Unseen stores nothing from the launch and needs no student account (ADR-041).

## In the course platform

Register a new LTI 1.3 tool with these values (replace the host with your Unseen site):

| Field | Value |
|---|---|
| Tool URL or target link URI | `https://<host>/reference` |
| Initiate login URL (OIDC login) | `https://<host>/api/lti/login` |
| Redirection URI (launch) | `https://<host>/api/lti/launch` |
| Public key or keyset URL | not needed (Unseen sends no grades yet) |
| Launch container | New window |

Choose "New window": browsers block the sign-in cookie inside an embedded frame, and Unseen pages
refuse to be framed. To link one lesson, set the activity's target link URI to that page, for
example `https://<host>/reference/explore?preset=parabola-basic` or `https://<host>/reference/surface`.

## In Unseen

The platform gives you an issuer, a client id, an authorization endpoint, a keyset URL and a
deployment id. Add them to the `LTI_PLATFORMS` variable of the environment (these are public
values, not secrets):

```
aws amplifygen3 var set LTI_PLATFORMS '[{"issuer":"https://moodle.example.edu","clientId":"AbC123","authUrl":"https://moodle.example.edu/mod/lti/auth.php","jwksUrl":"https://moodle.example.edu/mod/lti/certs.php","deploymentIds":["1"]}]'
```

Leave `deploymentIds` out to accept every deployment of that client. Redeploy for the change to apply.

## What is checked

- The login step sends a fresh state and nonce, kept in a 10 minute cookie.
- The launch checks the token's RS256 signature against the platform's keyset, its issuer, audience
  and expiry, the nonce, LTI version 1.3.0, the message type and the deployment id.
- The student is only ever sent to a page on the Unseen site. The cookie is cleared after one use.

Not yet: deep linking (picking a lesson from inside the platform), grade passback and names and roles.
