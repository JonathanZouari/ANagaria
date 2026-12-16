# Product Requirements Document — AI Wardrobe Sales & Design Platform

**Version:** 1.0 | **Date:** 7 December 2026 | **Status:** Product scope approved; implementation details and external dependencies pending validation

## 1. Executive summary

Build a responsive web application for a single carpentry business specializing in wardrobes and walk-in closets. The application replaces the carpenter's routine sales interactions with a self-service purchasing journey driven by manual configuration, a text AI agent, and a real-time voice AI agent. Customers configure a wardrobe, inspect an interactive 3D representation, obtain an automatically calculated quote, and submit an order. The carpenter retains professional control over manufacturability, dimensions and any necessary design corrections. Payment is requested only after professional approval and customer acceptance of the applicable design and price. Manufacturing operations remain outside the application.

### 1.1 Decision classification
- **[APPROVED]** Explicitly selected during the 20-question interview or the final DevOps confirmation.
- **[RECOMMENDED]** Proposed implementation, acceptance criterion, architecture detail or safeguard; not an independently approved product feature.
- **[TBD]** Unresolved business rule, external dependency or technical decision. Do not silently choose a value or represent a placeholder as a verified production rule.

Unless specifically marked approved, technical schemas, endpoints, status names, test cases and delivery sequencing below are recommendations. This document does not authorize deployment, purchase of services, or live financial transactions.

## 2. Goals, users and scope

**[APPROVED]** Primary goal: automate the sales and purchasing process while retaining human professional approval before payment. The application serves one carpentry business, not a marketplace or SaaS platform.

**[RECOMMENDED]** Product outcomes: reduce manual sales time; enable customers to complete designs without staff assistance; ensure displayed prices match server-calculated quotes; reduce invalid configurations reaching the carpenter; maintain a traceable link between approved design, accepted price and payment.

### 2.1 Users
- Guest customer: browse, configure and interact with AI without creating an account.
- Registered customer: save designs, submit orders, review revised designs and complete payment.
- Carpenter / business administrator: manage catalog, components, price lists, customers, orders, basic dimension limits and professional review.
- **[TBD]** Whether administrator and professional reviewer are separate roles, whether additional employees exist, and detailed permissions.

## 3. Approved decision register

| ID | Selected option | Approved requirement |
|---|---|---|
| D01 | C | Complete purchase journey with professional review before final approval. |
| D02 | D | Browse existing catalog models, customize a base model, or design from scratch manually or using AI. |
| D03 | B | Wardrobes and walk-in closets only. |
| D04 | A | Customer manually provides dimensions; no camera-based measurement requirement. |
| D05 | B | Advanced customization: dimensions, compartments, shelves, drawers, hanging rails, door types, mirrors, handles, materials and finishes. |
| D06 | B | Interactive 3D visualization, rotation, zoom, opening/closing doors and inspecting interiors. |
| D07 | C | End-to-end sales and design AI agent: needs discovery, questions, design suggestions, modifications, price explanations and purchase guidance. |
| D08 | D | Hybrid pricing: fixed catalog prices and dynamic custom pricing, with administrator-managed price lists and rules. |
| D09 | B | Basic automatic validation: min/max dimensions, component compatibility and geometric collisions. |
| D10 | C | Payment after professional approval; automatic payment link. |
| D11 | C | Carpenter directly edits design and sends revised configuration and updated price for customer acceptance. |
| D12 | A | Basic order management; manufacturing managed externally. |
| D13 | C | Progressive authentication: registration required to save a design or submit an order; customer portal. |
| D14 | B | Business administration: catalog, models, materials, colors, components, images, price lists, dimension limits, customers and orders. |
| D15 | A | Responsive web application only. |
| D16 | C | Integrated real-time voice, text chat and manual design using shared configuration state. |
| D17 | A | Single carpentry business. |
| D18 | A | Python/FastAPI backend; HTML/CSS/JavaScript frontend; Three.js; Supabase; Railway. |
| D19 | A | Paid commercial AI APIs with function calling for text and voice workflows. |
| D20 | C | End-to-end MVP containing all approved capabilities, implemented in stages. |
| D21 | Final confirmation | Separate frontend/backend folders, dev/main branches, Railway development and production environments, each with frontend and backend services, linked to corresponding branches. |

## 4. Customer journeys

### 4.1 Browse and configure
1. Enter the website as a guest; browse wardrobe or walk-in closet models or start from scratch.
2. Enter desired width, height and depth manually. The agent may collect explicitly provided values conversationally; it must not infer verified physical measurements.
3. Select components, internal layout and external appearance using manual controls, text chat, voice or any combination.
4. Inspect the interactive 3D representation and receive price feedback.
5. Resolve invalid dimensions, incompatible components or collisions before submitting a design.
6. Register when saving a design or submitting an order. Retrieve saved designs and orders from the customer portal.

### 4.2 Professional review and purchase
1. Customer reviews the design and quote and submits an order for professional review.
2. Carpenter inspects the configuration, dimensions, materials and price.
3. Carpenter approves the design or directly edits it. A revised design and revised price are sent for customer acceptance.
4. Once the relevant design is professionally approved and its applicable price accepted, the system automatically issues a payment link.
5. Customer pays via the selected payment provider. Confirm payment using a trusted provider notification, not a browser redirect alone (recommended).
6. The paid order and final specification become available to the carpenter. Production, shipping operations and installation operations are managed externally.

**[TBD]** Physical measurement requirement, rejection handling policy, notification channel, review turnaround, quote validity, delivery/installation pricing, and cancellation/refund terms.

### 4.3 Recommended exception behavior
- Invalid configuration: explain the failed rule; keep last valid state or show clearly marked invalid draft; block submission until resolved.
- Price unavailable: never fabricate a quote; flag the missing rule and prevent checkout.
- Revised order: previous acceptance and payment link must not authorize a different version or amount.
- Customer rejects revision: keep order unpaid and return to revision or cancellation workflow according to business policy (TBD).
- Payment failure or timeout: keep order unpaid and allow a safe retry under the applicable policy.
- AI outage: manual configurator remains usable; no simulated agent success.
- Guest session expiration: communicate unsaved work risk; retention policy TBD.

## 5. Functional requirements

The following requirements operationalize approved scope. Detailed controls and acceptance criteria are recommended unless identified as directly approved.

| ID | Requirement | Acceptance criterion (recommended) |
|---|---|---|
| FR-01 | Catalog for wardrobes and walk-in closets | Customer can browse available models with images, attributes and applicable pricing. |
| FR-02 | Three design entry paths | Existing model, customized template and blank design all enter the shared configuration workflow. |
| FR-03 | Manual dimension entry | Width, height and depth can be supplied and edited; units are explicit and invalid values rejected. |
| FR-04 | Advanced internal configuration | Customer can configure compartments, shelves, drawers and hanging rails, subject to basic validation. |
| FR-05 | Exterior configuration | Customer can select door types, mirrors, handles, materials, colors and finishes from supported options. |
| FR-06 | Interactive 3D | Model responds to configuration changes; orbit, zoom, door open/close and interior inspection work. |
| FR-07 | Text AI agent | Agent asks clarifying questions, recommends designs, uses tools to change the configuration and explains verified prices. |
| FR-08 | Real-time voice agent | Customer can converse by voice and request design changes while viewing the model. |
| FR-09 | Shared interaction state | Manual edits, text actions and voice actions refer to the same current configuration and price. |
| FR-10 | Hybrid pricing | Fixed catalog and dynamic custom quotes are computed using administrator-controlled rules. |
| FR-11 | Basic validation | Dimension limits, known incompatible components and geometric collisions are detected. |
| FR-12 | Progressive authentication | Guest may design; saving and order submission require registration. |
| FR-13 | Customer portal | Customer accesses own saved designs, submitted orders and relevant revisions/payment state. |
| FR-14 | Order submission | A design and associated quote are captured for professional review. |
| FR-15 | Professional review | Authorized carpenter can review and approve an order before payment. |
| FR-16 | Carpenter design corrections | Carpenter can edit configuration and price is recalculated under current applicable rules; customer receives revision for approval. |
| FR-17 | Customer acceptance of revisions | Payment is not enabled for a revised design until the customer accepts it and professional approval is valid. |
| FR-18 | Payment link | Automatically issue a link only after approval and required customer acceptance. |
| FR-19 | Payment status and handoff | Confirmed payment is associated with the correct order and final specification. |
| FR-20 | Business administration | Manage catalog models, materials, colors, components, images, dimension limits and price lists. |
| FR-21 | Customer/order administration | Review customers and order information and perform authorized review/correction actions. |
| FR-22 | Responsive web interface | Core customer and admin flows work in supported desktop and mobile browsers; exact support matrix TBD. |

### 5.1 Screen inventory (recommended)
- Public home/catalog and model detail pages.
- Configurator: 3D viewport, dimensions, internal layout, external appearance, price summary, validation messages, text chat and voice controls.
- Registration/sign-in and customer portal (saved designs, order details, revised offer, payment).
- Checkout/payment status page; provider-hosted payment page if supported.
- Admin: order inbox, professional review/editor, customer records, catalog editor, component/material/color/image management, price lists and basic constraints.

### 5.2 Configurator UX (recommended)
Use one configuration state across all input methods. Make selection context clear (e.g., which compartment is selected), expose pending actions and validation errors, and support correction of mistaken edits. The 3D representation is a visualization, not a certified manufacturing drawing. Mobile layout should preserve access to both preview and controls. Exact visual branding and language TBD.

## 6. Parametric configuration and 3D engine

**[APPROVED]** Interactive Three.js model with advanced configuration and basic validation. **[RECOMMENDED]** Use a structured geometry model rather than generative images as the source for rendering, prices and rules.

- Represent dimensions in a canonical integer unit (millimeters recommended); display units according to UI policy (TBD).
- Define wardrobe envelope, coordinate system, compartments, component types, placement, material/finish IDs, and door geometry. Walk-in closets require a layout representation that can support multiple wardrobe sections; exact supported room geometries and measurement inputs TBD.
- Compute geometry from state, not from separate independently maintained UI representations. Render doors with appropriate pivots or sliding trajectories; inspect interior with open doors.
- Distinguish structural panels and internal components in the model; thicknesses, tolerances and required clearances must be supplied by the carpenter, not invented.
- Validate dimensional bounds, positive dimensions, component fit and known overlaps; permitted contacts and intended intersections must be distinguished from actual collisions.
- Apply a version number to each saved configuration; reject or reconcile stale writes from concurrent manual, voice and text changes.
- Do not claim full engineering validation, load-bearing certification, cut-list generation or CNC readiness. These are outside approved scope.

**[TBD]** Supported door variants, exact layouts for walk-in closets, geometry constraints, fixed component dimensions, finishes/textures, handle placement, tolerance and door motion rules, and representative reference designs supplied by the business.

## 7. Pricing and quotation

**[APPROVED]** Fixed catalog model prices and dynamic custom prices, with administrator-managed price lists and pricing rules.

**[RECOMMENDED]** Implement server-side deterministic calculation. The agent reads pricing results; it does not invent prices or calculate binding prices independently.

- Catalog: use configured fixed price for the exact eligible standard model/version.
- Custom: evaluate approved rules against canonical configuration and selected components. The transition from fixed-price to custom pricing must be specified by the business (TBD).
- Store currency, line items, totals, rule version, design version, calculation timestamp and applicable expiry (TBD). Use decimal or integer minor units for money.
- Display consistent prices across catalog, configurator, chat and checkout. Explain line items from actual pricing results.
- Preserve accepted quote snapshots. Rule changes must not silently alter an accepted quote; re-quotation policy TBD.
- Never default missing prices to zero or present examples as live quotes.

Illustrative formula only: base charge + dimension-dependent charges + selected components + material/finish adjustments + applicable delivery/installation + applicable taxes/discounts. Every term, tax treatment, currency and rounding policy is TBD; no formula is approved by this example.

## 8. AI agent requirements and safeguards

### 8.1 Capabilities
**[APPROVED]** Commercial text and real-time voice AI APIs, function calling, conversational needs discovery, design suggestions, configuration modifications, price explanations and end-to-end purchase guidance. Manual, text and voice interaction share the same state.

**[RECOMMENDED]** Agent architecture: conversation layer → constrained tool gateway → backend configuration/catalog/validation/pricing services → current state → frontend rendering and user response. Use structured arguments, schema validation, authorization checks and version checks. A tool's successful result, not the model's assertion, determines whether an action happened.

| Suggested tool | Purpose |
|---|---|
| get_catalog / get_options | Retrieve valid product and component choices. |
| get_configuration | Read current design and version. |
| set_dimensions | Apply explicitly supplied dimensions. |
| update_components | Add/remove/update supported compartments and fittings. |
| set_appearance | Update materials, colors, doors and finishes. |
| validate_configuration | Retrieve rule and collision findings. |
| calculate_quote | Get authoritative pricing result. |
| prepare_order | Prepare a reviewable order summary; submission follows customer authorization. |
| get_order_status | Read own order/revision/payment state. |

Tool names and granularity are illustrative. The agent must not approve professional review, modify pricing rules, bypass permissions, mark orders paid, independently charge customers or make unsupported engineering guarantees.

### 8.2 Real-time voice and synchronization (recommended)
- Start microphone access only after user action and clear permission; provide stop/mute and text/manual fallback.
- Maintain conversational context and active configuration identity across voice/text modes. Handle interruptions and repeated requests without duplicating mutations.
- Route mutations through backend validation; return an authoritative state/version; synchronize frontend immediately after acknowledged updates.
- If a tool fails, explain that failure rather than stating that the design changed.
- Use short-lived scoped credentials if the selected provider supports direct browser voice connections; never expose permanent API secrets.
- Apply rate limits, session time limits, quotas and budget safeguards, especially for guests. Numerical limits TBD.
- Evaluate provider quality using representative domain vocabulary, accents and target languages; Hebrew support is a suggested evaluation dimension, not a confirmed language requirement.

**[TBD]** AI provider/model, realtime transport, conversation retention, whether transcripts or recordings are stored, consent text, supported languages, fallback behavior, quotas and cost ceiling. No provider-specific feature or pricing is asserted in this PRD.

## 9. Order and payment integrity

**[RECOMMENDED]** Suggested state machine (names illustrative): DRAFT → SUBMITTED → UNDER_REVIEW → APPROVED or REVISION_PENDING_CUSTOMER → APPROVED → PAYMENT_PENDING → PAID → HANDED_OFF. A revision pending acceptance must carry a distinct version; if approval is not already valid for that version, return to review. Rejection/cancellation/refund states and transitions depend on policies TBD.

Invariants:
- Only authorized professional users can record professional approval.
- Approval references the exact immutable design version and applicable quote.
- Revised versions invalidate earlier acceptance/payment eligibility; the customer sees differences and accepts the updated offer.
- Payment link creation requires correct order, approved version, required acceptance and exact amount/currency.
- Payment success is verified server-side using provider-supported authenticated callbacks and reconciliation. Duplicate notifications must be idempotent.
- Old or mismatched payment attempts must not mark a revised order paid; route anomalies for manual reconciliation.
- Store payment references and statuses, not raw card numbers or security codes. Prefer hosted payment pages where supported.
- Handoff contains the approved configuration, dimensions, selected materials/components, quote and payment reference. Production management is explicitly outside scope.

**[TBD]** Provider, invoicing/receipts, tax treatment, settlement, refunds, cancellations, link expiration, payment retry, late payments, and reconciliation procedures. Live payments are blocked until policy and integration are verified.

## 10. System architecture

**[APPROVED]** HTML/CSS/JavaScript frontend with Three.js, Python/FastAPI backend, Supabase, paid AI APIs, Railway, and separate frontend/backend deployment services.

**[RECOMMENDED]** Modular monolith backend initially; avoid microservices, additional queues or caches unless demonstrated necessary. Supabase PostgreSQL as authoritative persistent store; Supabase Auth and Storage recommended for authentication and business images respectively. The backend owns authorization, configuration rules, pricing and order transitions.

```mermaid
flowchart TD
  U[Customer browser] --> FE[HTML CSS JS / Three.js]
  A[Carpenter browser] --> FE
  FE --> API[FastAPI backend]
  API --> CFG[Configuration and validation]
  API --> PRICE[Pricing and catalog]
  API --> ORD[Order review and payment workflow]
  API --> AG[Agent tool gateway]
  AG --> CFG
  AG --> PRICE
  AG --> AI[Commercial AI APIs]
  API --> DB[(Supabase PostgreSQL)]
  ORD --> PAY[Payment provider TBD]
  PAY -->|Verified webhook| API
```

Voice transport may be direct browser-to-provider using temporary credentials or server mediated, subject to provider selection. Diagram shows logical dependencies, not a final network topology.

## 11. Logical data model (recommended)

| Entity | Key attributes and relationships |
|---|---|
| profiles | auth user ID, contact details, role; role model TBD |
| catalog_models | category, title, description, images, template configuration, fixed price eligibility, active flag |
| materials_finishes | type, color, finish, texture/image reference, active flag |
| component_types | category, allowed attributes, dimensions, compatibility references |
| dimension_constraints | scope, min/max dimensions, applicability, version |
| configurations | owner/session, model reference, current version, status |
| configuration_versions | configuration ID, version, structured geometry and selections, author, timestamp |
| price_rules | type, applicability, values/formula parameters, version, active status |
| quotes | design version, rule version, line items, total, currency, expiry/status |
| orders | customer, selected design/quote, current lifecycle status |
| professional_reviews | order, design version, reviewer, outcome, notes, timestamp |
| customer_acceptances | order, design version, quote ID, actor, timestamp |
| payments | order, quote, provider reference, expected amount/currency, status |
| payment_events | provider event ID, payment reference, processing state; unique event key |
| audit_events | actor, action, resource/version, timestamp, non-sensitive metadata |
| conversation_sessions | user/guest session, active configuration, provider metadata; content retention TBD |

Use foreign keys, unique constraints, transactional status updates and access controls. Versioned JSONB for configuration is one proposed representation; normalize searchable catalog/pricing data as appropriate. Guest draft storage and deletion policies are TBD. Do not add multi-tenant entities unless scope changes.

## 12. Proposed API surface

All routes are illustrative, versioned under `/api/v1`; exact payloads and authentication contracts are to be documented in OpenAPI during implementation.

| Method and route | Purpose |
|---|---|
| GET /catalog/models | Browse available models |
| GET /catalog/options | Retrieve permitted options |
| POST /configurations | Start draft |
| GET /configurations/{id} | Read authorized current state |
| PATCH /configurations/{id} | Apply version-checked change |
| POST /configurations/{id}/validate | Evaluate basic constraints |
| POST /configurations/{id}/quote | Calculate authoritative quote |
| POST /agent/chat | Text interaction using tool gateway |
| POST /agent/voice/session | Establish scoped voice session |
| POST /orders | Submit registered user's design and quote |
| GET /orders/{id} | Read authorized order |
| POST /orders/{id}/accept | Accept specific design/quote revision |
| POST /admin/orders/{id}/review | Record professional review |
| POST /admin/orders/{id}/revision | Create corrected design version |
| POST /orders/{id}/payment-link | Idempotent eligible payment-link creation or retrieval |
| POST /payments/webhook | Verify and process provider event |
| GET/POST/PATCH /admin/catalog/... | Manage catalog and components |
| GET/POST/PATCH /admin/pricing/... | Manage price lists/rules |
| GET/POST/PATCH /admin/constraints/... | Manage dimension limits |

Automatic payment-link issuance is triggered by workflow eligibility, not dependent on the customer manually calling the route. Suggested API error format: code, human-readable message, field errors, request ID, and current version when relevant. Use appropriate HTTP status codes for authorization, conflicts and validation failures.

## 13. Non-functional requirements

**[RECOMMENDED]** Acceptance thresholds are proposed engineering targets, not user-approved service-level commitments; calibrate on representative devices and workloads before release.

| Area | Proposed requirement / target |
|---|---|
| Responsiveness | Interactive 3D aiming for at least 30 FPS on agreed reference devices for typical supported designs; measure complexity and fall back gracefully. |
| Manual changes | Local preview target under 200 ms for ordinary edits, with authoritative backend result clearly synchronized. |
| Pricing/validation | Target p95 under 1 second for typical configuration requests, excluding network variance where measured separately. |
| Voice | Measure end-of-user-turn to first audible response and tool-to-render latency; establish target after POC, not an unsupported guarantee. |
| Accessibility | Aim for WCAG 2.2 AA; keyboard controls and textual alternatives for essential 3D-only information. |
| Security | HTTPS, server-side authorization, safe secret storage, input validation and least privilege. |
| Reliability | Payment and order transitions are transactional/idempotent; recover from provider/network failures. |
| Privacy | Data minimization, explicit microphone access, documented retention/deletion, no unnecessary recording. |
| Maintainability | Separate UI, geometry, pricing, validation, AI and order modules; typed request schemas and automated tests. |
| Observability | Structured logs, request IDs, error metrics, AI usage/cost metrics, payment reconciliation alerts; redact sensitive data. |
| Recovery | Define backup/restore procedure and test it; RPO/RTO and Supabase plan TBD. |

## 14. Security and access control (recommended)

- Guest access limited to public catalog and scoped own draft/session; enforce usage limits and prevent unauthorized draft access.
- Registered customer may read/edit their own eligible drafts and read their own orders; cannot approve orders professionally or manipulate authoritative prices.
- Admin functions require server-enforced role checks. Use Supabase RLS for direct client-accessible tables, and independently enforce authorization in backend services using privileged credentials.
- Separate business settings from customer-controlled data. Treat user inputs, catalog text and AI output as untrusted; enforce allowlisted tools and argument schema validation.
- Prevent cross-user access, injection, XSS, CSRF where relevant, abuse of voice credentials and unauthorized payment calls.
- Keep API keys, service-role keys and payment signing secrets server-side; use environment-specific credentials. No secrets in repository, browser bundle or logs.
- Maintain auditable review, acceptance, pricing changes and payment transitions. Avoid logging full conversation content unless retention is explicitly approved.
- Legal/privacy/commercial compliance for actual jurisdiction is a release dependency, not asserted by this document.

## 15. GitHub and Railway deployment

**[APPROVED]** Separate frontend and backend directories, `dev` and `main` branches; one Railway project with two environments, each containing frontend and backend services. Development tracks `dev`; production tracks `main`.

```text
repository/
  frontend/       # HTML, CSS, JavaScript, Three.js assets and UI
  backend/        # FastAPI, domain services, AI tools and tests
  README.md
  .gitignore
  .github/        # recommended CI workflows
```

| Railway environment | Branch | Services |
|---|---|---|
| Development | dev | frontend + backend |
| Production | main | frontend + backend |

**[RECOMMENDED]** Set appropriate service root directories, build/start commands and environment variables. Configure frontend API origin and backend CORS allowlist per environment. Use independent Supabase development/production databases and payment sandbox/live credentials; exact Supabase environment strategy TBD. Protect main, require reviewed pull requests and passing CI; manage schema migrations explicitly and define rollback procedure. CI should include Python lint/test, JavaScript tests, dependency and secret scanning, and smoke tests. Keep production AI and payment keys isolated. No Railway project, repository or deployment files have been created by this PRD.

## 16. Testing and acceptance

**[RECOMMENDED]** Use synthetic catalog/price fixtures clearly separated from live data. Test the following before release.

| Test area | Required scenario to verify proposed design |
|---|---|
| Geometry | Min/max boundary, invalid dimensions, overlapping components, door clearance, representative wardrobe and walk-in layouts. |
| Pricing | Fixed model price, custom calculation, missing pricing rule, price rule revision, rounding and exact quote total. |
| AI text | Needs discovery, supported edit, ambiguous request clarification, unsupported request, failed tool and price explanation. |
| AI voice | Spoken design change, interruption, duplicate request, permission denial, network failure and text fallback. |
| Shared state | Manual edit followed by agent query; simultaneous stale edits; 3D and price match current committed version. |
| Auth | Guest design; registration on save/submit; access to own designs only; administrator permission enforcement. |
| Professional review | Approve valid submission; revise design; recalculate price; customer accepts updated offer. |
| Payment | Pre-approval link denied; accepted revision eligible; duplicate and forged callbacks; mismatched amount; failed payment; successful handoff. |
| Administration | Changes to catalog, materials, prices and dimension limits are reflected correctly without silently changing historical orders. |
| UX | Desktop/mobile, keyboard access, loading/error states and readable order summary. |
| Security | Cross-user access, privilege escalation, prompt injection, tool argument validation, leaked secrets and abuse limits. |
| Deployment | Dev/main route to correct Railway environments; smoke tests, migration and recovery checks. |

Suggested test layers: unit tests for domain rules, API integration tests with test database, geometry/render tests, mocked provider tests, payment sandbox tests and browser E2E flows. AI evaluation set should include realistic customer requests and expected tool calls, final state, correctness of quoted prices and refusal to invent unsupported details. Dataset size and release thresholds TBD.

## 17. Phased MVP delivery (recommended sequence)

**[APPROVED]** Deliver all 20 decisions in a staged end-to-end MVP. No individual phase is a substitute for the approved final MVP.

| Phase | Deliverables | Exit gate |
|---|---|---|
| 0 — Feasibility | Representative geometry, Three.js render, manual state mutation and text/voice tool POC; collect business data. | Demonstrate valid model updates and measure provider latency/cost on representative cases. |
| 1 — Foundation | Repository structure, development deployment, schema/auth, catalog foundations. | Environments separated; authorized API and sample catalog work. |
| 2 — Configurator | Parametric design, manual controls, 3D, advanced components and basic validation. | Representative wardrobe and agreed walk-in designs render and validate correctly. |
| 3 — Pricing | Hybrid pricing and versioned quotes; admin-managed rules. | Carpenter verifies calculations against real reference quotes. |
| 4 — AI | Text and realtime voice tools with shared state, fallback and usage safeguards. | Agent and manual edits stay synchronized; test scenarios pass. |
| 5 — Business workflow | Customer portal, admin catalog/pricing, submission, review, revisions and acceptance. | End-to-end approved and revised order flows pass. |
| 6 — Payment | Provider sandbox, automatic link, verified callbacks and handoff. | No payment before approval; sandbox reconciliation and negative tests pass. |
| 7 — Release | Security/UX tests, production configuration, backup, monitoring, business UAT. | All approved scope passes acceptance; unresolved release-blocking policies are closed. |

No timeline, budget or staffing plan was approved. Estimate after POC and receipt of business rules. Phase ordering may be adjusted without changing approved scope.

## 18. Success metrics (recommended)

| Metric | Definition |
|---|---|
| Self-service submission rate | Orders submitted without manual sales intervention / submitted orders. |
| Sales labor reduction | Baseline staff sales minutes minus staff sales minutes after launch, excluding required professional review or tracked separately. |
| Conversion | Paid orders / eligible design sessions, with consistent cohort/window. |
| First-pass professional approval | Designs approved without correction / reviewed designs. |
| Pricing accuracy | Share of test/reference quotes matching carpenter-approved calculation. |
| AI action correctness | Successful, intended, valid state mutations / evaluated agent action requests. |
| Voice latency | Median and p95 measured response and tool-to-render latency. |
| AI cost | Provider usage cost per session, submitted order and paid order. |
| Payment consistency | Count of duplicate/mismatched or incorrectly authorized payment transitions. |

Baseline and numerical targets are TBD; define before pilot. Recommended hard safety gate: no known unauthorized payment or approval transitions in release tests.

## 19. Out of scope

No kitchens or unrelated furniture; camera-based measurement or room scanning; AR; generative photorealistic rendering; separate technical 2D drawing requirement; advanced manufacturing rule engine; automated CNC/cut-list production; ERP, inventory, purchasing, staff scheduling or manufacturing management; operational delivery/installation management; WhatsApp or telephone agents; native mobile apps; multi-tenant SaaS or marketplace; dedicated AI knowledge administration; advanced business analytics. These exclusions reflect the interview; basic operational telemetry for testing and safe running is a recommendation, not an advanced analytics feature.

## 20. Open decisions and dependencies

| ID | Open item | Owner / recommended resolution | Release impact |
|---|---|---|---|
| T01 | AI provider, models, voice transport | Technical team: evaluate POC quality, latency, cost and tool support. | Blocks final AI integration. |
| T02 | Actual pricing rules, fixed/custom eligibility, currency, tax, rounding | Carpenter/business owner: provide validated examples and rule definitions. | Blocks trustworthy quotes/live sales. |
| T03 | Geometry constraints, component compatibility, tolerances, walk-in layouts | Carpenter + technical team: define supported designs and verify reference fixtures. | Blocks production-ready configuration. |
| T04 | Physical measurement and responsibility policy | Carpenter: define who verifies dimensions, when and how. | Blocks final professional review policy. |
| T05 | Catalog, material/finish assets, components and actual prices | Business owner: supply authoritative data and images. | Blocks real customer catalog. |
| T06 | Payment provider, invoicing, reconciliation | Business owner + technical team: select and validate provider. | Blocks live payments. |
| T07 | Delivery/installation inclusion, geography, pricing | Business owner: specify terms and calculation. | Blocks final quote where applicable. |
| T08 | Supported UI and voice languages | Business owner: select target languages and RTL needs. | Blocks final localization/voice acceptance. |
| T09 | Auth methods and guest retention | Business owner + technical team: select login/verification and draft policy. | Blocks final auth/privacy configuration. |
| T10 | Notification channels and templates | Business owner: decide email/SMS/in-app delivery of revision and payment links. | Blocks customer notification workflow. |
| T11 | Brand and UX assets | Business owner: provide name, logo, palette and content. | Blocks final branding. |
| T12 | Staff roles and detailed permissions | Business owner: determine staff access model. | Blocks production authorization policy. |
| T13 | Environment-specific Supabase setup and recovery requirements | Technical team: define isolation, backups, migrations, RPO/RTO. | Blocks production infrastructure acceptance. |
| T14 | Conversation retention, recording consent, privacy and security policies | Business owner + relevant specialists: approve data handling. | Blocks production personal-data processing. |
| T15 | Commercial terms: cancellation, refund, warranty, quote expiry, review/rejection and retry policy | Business owner + relevant specialists: approve terms. | Blocks live sales. |
| T16 | AI cost ceilings, guest limits and abuse handling | Business owner + technical team: agree operating budget and safeguards. | Blocks unrestricted public agent access. |
| T17 | Performance benchmarks, pilot cohort, success targets and UAT sign-off | Business owner + technical team: define measurable thresholds after POC. | Blocks final release acceptance. |

Owners are suggested roles, not assigned individuals. A TBD may be prototyped with explicitly labeled test values, but it must not be silently resolved by a developer or AI coding agent for production.

## 21. Final definition of done

The approved end-to-end MVP is complete when a guest can browse or start a supported wardrobe/walk-in closet, configure it manually and through both AI modes, inspect the shared 3D model, receive a valid automatic quote, register and submit an order; the carpenter can professionally approve or revise it; the customer can accept the applicable revision and pay only after approval; the verified paid order and final specification are available to the carpenter. Business administration is functional, and the application operates with separate frontend/backend services in the approved Railway dev/production setup.

Recommended release conditions: business rules supplied and validated; automated and manual acceptance tests pass; payment sandbox and live readiness verified; security/privacy review completed; critical TBDs resolved; business owner signs off. No unapproved capabilities should be added without an explicit scope decision.

---
**End of PRD.**
