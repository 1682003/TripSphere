TripSphere Assessment 09 — Docker Travel Stack
Audit date: 2026-12-13 02:04:38 +05:30
Docker engine: 29.10.1
Compose validation: PASS

Configured services:
postgres
redis
backend
pricing-service
frontend
search-service

Container audit:

Service         Exists Running Health  RestartPolicy  Image
-------         ------ ------- ------  -------------  -----
postgres          True    True healthy unless-stopped postgres:16-alpine
redis             True    True healthy unless-stopped redis:7-alpine
backend           True    True healthy unless-stopped tripsphere-backend
pricing-service   True    True healthy unless-stopped tripsphere-pricing-service
frontend          True    True healthy unless-stopped tripsphere-frontend
search-service    True    True healthy unless-stopped tripsphere-search-service




HTTP audit:

Service         URL                           StatusCode Passed
-------         ---                           ---------- ------
Backend API     http://127.0.0.1:14011/health        200   True
Frontend        http://127.0.0.1:13311               200   True
Pricing Service http://127.0.0.1:18002/health        200   True
Search Service  http://127.0.0.1:18003/health        200   True




PostgreSQL readiness: True
Redis readiness: True

Dockerfile review:

File                       Exists HasNonRootUser HasHealthcheck HasMultiStage
----                       ------ -------------- -------------- -------------
backend\Dockerfile           True          False          False         False
frontend\Dockerfile          True          False          False          True
pricing-service\Dockerfile   True          False          False         False
search-service\Dockerfile    True          False          False         False




This is an audit report, not an assessment pass declaration.
Only verified checks are recorded as passing.
