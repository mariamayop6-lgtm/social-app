# Social App - Backend

Node.js + Express + MongoDB (Mongoose).

## Modules
**Auth:** registration + email verification (OTP), login (access + refresh token), token refresh (rotation) & revocation, password reset (OTP), Google OAuth 2.0.
**User:** profile get/update, follow/unfollow (+ follow requests for private accounts), search & suggestions, privacy settings (public/private).

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and fill in the values
3. Make sure MongoDB is running (local or Atlas)
4. `npm run dev`  (or `npm start`)

If `SMTP_HOST` is empty, verification / reset codes are printed in the terminal.

## Endpoints
Auth (`/api/auth`)
- POST `/register` {name, username, email, password}
- POST `/verify-email` {email, otp}
- POST `/resend-verification` {email}
- POST `/login` {email, password} -> accessToken + refreshToken
- POST `/refresh` {refreshToken} -> new accessToken + refreshToken (old one is revoked)
- POST `/logout` {refreshToken}
- POST `/logout-all` (Bearer token)
- POST `/forgot-password` {email}
- POST `/reset-password` {email, otp, newPassword}
- POST `/google` {idToken}

Users (`/api/users`, header `Authorization: Bearer <accessToken>`)
- GET `/me` | PATCH `/me` {name, username, bio, avatar}
- PATCH `/me/settings` {isPrivate}
- GET `/search?q=ahmed&page=1&limit=10`
- GET `/suggestions`
- GET `/:id` | GET `/:id/followers` | GET `/:id/following`
- POST `/:id/follow` | DELETE `/:id/follow`
- GET `/follow-requests` | POST `/follow-requests/:id/accept` | DELETE `/follow-requests/:id`
