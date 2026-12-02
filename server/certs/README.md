# Supabase database CA

`supabase-ca.crt` is the public Supabase Root 2021 CA used to verify database TLS. Vercel includes this file in the API function. Runtime connections verify the chain and hostname; Prisma Migrate uses the same CA with its strict option.

- Source: <https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt>
- SHA-256: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`
- Expiry: 26 April 2031, 10:56:53 UTC.

The migration downloaded this certificate over HTTPS and checked its fingerprint, CA properties, self-signature and validity. Refresh the trust anchor after a verified provider CA rotation.

See [Supabase SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement) and [node-postgres SSL configuration](https://node-postgres.com/features/ssl).
