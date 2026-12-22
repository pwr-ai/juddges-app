# prod-v1.5.54

> Release Notes for Version prod-v1.5.54

_Generated on 2026-12-19 from `prod-v1.5.53..HEAD` (3 commits)._

## Summary
This release includes important fixes to authentication and build processes, enhancing the overall stability and functionality of the application.

## Highlights
- Improved local verification of ES256/RS256 access tokens against Supabase JWKS.
- Updated build process to stub the @aws-sdk/client-s3 for unzipper 0.12.
- Dependency updates for cross-spawn and unzipper, along with a bump to dnspython.

## Authentication Improvements
- Verified ES256/RS256 access tokens locally against Supabase JWKS.

## Build Process Enhancements
- Stubbed @aws-sdk/client-s3 for unzipper 0.12.

## Dependency Updates
- Overrode cross-spawn and unzipper, and bumped dnspython.

## Source Commits
- `64c82ed5` fix(auth): verify ES256/RS256 access tokens locally against Supabase JWKS
- `77b5d1cf` fix(build): stub @aws-sdk/client-s3 for unzipper 0.12
- `1731dec8` fix(deps): override cross-spawn and unzipper, bump dnspython
