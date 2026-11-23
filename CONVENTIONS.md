# Conventions
- Keep route handlers thin; business rules belong in services.
- Validate all request data on the backend.
- Never trust role or user ID sent by the browser.
- Use parameterized SQL for every query.
- All booking conflict checks and inserts must share one transaction connection.
- Add tests for every business rule and authorization boundary.
- Do not commit `.env`, passwords, tokens, or private keys.
