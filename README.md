# Ishtirak

Staff authentication and the initial protected workspace for Ishtirak, built with Next.js 16, Auth.js Credentials, Prisma 7, and MySQL.

## Configure

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to the MySQL 8 connection string.
2. Set `AUTH_SECRET` to a unique random value. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
3. Set `AUTH_URL` to the application origin, such as `http://localhost:3000` for local development.
4. Install dependencies with `npm install`.
5. Apply the database migration with `npx prisma migrate deploy`.
6. Generate Prisma Client with `npx prisma generate`.

The new migration creates only `login_attempts`; it does not change existing staff or billing data.

## Create the first operator

There is no public registration or startup-time user creation. Run the bootstrap command once from a secure PowerShell session after the migration is applied. The script refuses to run if an OPERATOR already exists and hashes the password with bcrypt before storing it.

```powershell
$env:BOOTSTRAP_OPERATOR_NAME = Read-Host "Operator name"
$env:BOOTSTRAP_OPERATOR_EMAIL = Read-Host "Operator email"
$securePassword = Read-Host "Operator password (12+ characters)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:BOOTSTRAP_OPERATOR_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  npm run bootstrap:operator
} finally {
  Remove-Item Env:BOOTSTRAP_OPERATOR_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_OPERATOR_NAME -ErrorAction SilentlyContinue
  Remove-Item Env:BOOTSTRAP_OPERATOR_EMAIL -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}
```

After bootstrap, OPERATORs can create staff accounts at `/dashboard/staff`. There is no public account-creation route.

## Run and test

```powershell
npm run dev
npm test
npm run build
```

Open `http://localhost:3000/login` to sign in. The application uses Auth.js encrypted JWT sessions in HTTP-only cookies, with an eight-hour maximum age. Login failures are limited to five per account per 15-minute window using MySQL-backed counters.

## Password reset cleanup

Password reset records are cleaned opportunistically at most once per hour. The cleanup removes only records older than 24 hours whose expiry or invalidation state is old. Active reset records and codes younger than 24 hours are preserved.

For production environments, run this read-only-safe operational cleanup periodically with the application’s normal database tooling instead of relying only on opportunistic cleanup:

- Delete `password_reset` rows with `expires_at < 24 hours ago`, or with `used_at < 24 hours ago`, or with `invalid_at < 24 hours ago`.
- Do not delete active rows with no `used_at` or `invalid_at` and an expiry in the future.

A scheduled database job or application worker can provide the cleanup when volume grows. No destructive command should be run without confirming the database and retention requirements.

## Authorization

- OPERATOR: all defined permissions, including staff management.
- OFFICE: dashboard, subscriber and route management, and reading management.
- READER: reading access and entry only.
- COLLECTOR: payment creation and receipt issuance only; payment edit/delete are denied.

The TDD and PRD PDFs were not present in the workspace when this implementation was made. OFFICE permissions above follow the responsibilities stated in the implementation request and should be checked against the TDD. Reader route assignment remains unresolved; no assignment rule is implemented.

## Session architecture note

Auth.js Credentials requires JWT sessions and does not support its database-session strategy. This implementation uses Auth.js's encrypted, HTTP-only JWT cookie, and performs server-side authorization by reloading the active user's role from MySQL. It does not persist session records in MySQL, and immediate single-session revocation is not available; deactivation blocks access on the next protected request, while a copied token remains valid until expiry unless its secret is rotated.