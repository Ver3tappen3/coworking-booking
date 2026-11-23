# SPEC: Coworking Booking System

## Goal
A web application where clients can browse coworking desks and meeting rooms and reserve them for a time interval.

## Roles
- `client`: browse resources, create/cancel own bookings, view own booking history.
- `employee`: view daily bookings and update booking statuses.
- `admin`: manage resources and users, view reports.

## Core entities
Users, resources, bookings, refresh_tokens, booking_status_logs, penalties.

## Business rules
1. Reservations for the same resource cannot overlap.
2. Booking intervals are half-open: `[start_at, end_at)`, so one booking may start exactly when another ends.
3. Cancelling less than two hours before start creates one penalty.
4. Three penalties trigger a seven-day booking block.
5. Only the owner may view/cancel their booking.
6. Valid transitions: created -> confirmed/cancelled; confirmed -> completed/cancelled. Completed and cancelled are terminal.
7. Status change and audit-log insert are atomic.

## API
- `POST /api/auth/register`, `/login`, `/refresh`, `/logout`
- `GET /api/resources`
- `GET /api/resources/:id`
- `POST /api/bookings`, `GET /api/bookings/my`, `PATCH /api/bookings/:id/cancel`
- `GET /api/employee/bookings`, `PATCH /api/employee/bookings/:id/status`
- `POST /api/admin/resources`, `PATCH /api/admin/resources/:id`, `DELETE /api/admin/resources/:id`
- `GET /api/admin/reports.csv`, `GET /api/admin/users`

## Screens
Login/register, resource catalog, client bookings, employee day view, admin resource/report view.
