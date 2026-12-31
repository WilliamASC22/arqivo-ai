# Arqivo AI

### A unified multimodal AI and agentic intelligence platform

Arqivo AI is a full-stack TypeScript
application combining conversational AI,
creative generation, knowledge retrieval,
multi-agent orchestration, multimodal
processing and AI evaluation in one
integrated workspace.

**Live application:**

https://arqivo-ai.vercel.app

## Project Highlights

- Multi-model inference and task-based routing
- Conversational AI with persistent local history
- Text-to-image generation
- Retrieval-augmented generation
- Real 384-dimensional embeddings
- Quantized semantic vector retrieval
- Multi-stage agent orchestration
- Validated deterministic tool execution
- Structured Case Intelligence workflows
- Image understanding and AI-assisted OCR
- Browser-local PDF text extraction
- Speech recognition and synthesis
- Source-grounded encyclopedia research
- Deterministic CSV analytics
- Reusable sequential AI workflows
- Model and pipeline evaluation
- Execution telemetry and audit records
- Expiring provider approvals
- Atomic quota and compute governance

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Backend | Cloudflare Workers |
| AI inference | Cloudflare Workers AI |
| Database | Cloudflare D1 |
| Visitor verification | Cloudflare Turnstile |
| Authentication | Signed anonymous sessions |
| Document extraction | Mozilla PDF.js |
| Research | Wikimedia REST API |
| Automated testing | Vitest |
| CI | GitHub Actions |
| Frontend hosting | Vercel |

## Architecture

```mermaid
flowchart LR
    A[Next.js Workspace]
    B[Authenticated API Proxy]
    C[Cloudflare Worker]
    D[Quota and Provider Governance]
    E[Workers AI]
    F[(D1 Telemetry)]
    G[(Browser Storage)]

    A --> B --> C --> D --> E
    C --> F
    D --> F
    A --> G
```

## Workspaces

| Workspace | Purpose |
| --- | --- |
| Overview | Unified application dashboard |
| AI Chat | Conversational model inference |
| Image Studio | Text-to-image generation |
| Knowledge | Semantic retrieval and RAG |
| AI Agents | Planner and tool execution pipelines |
| Case Intelligence | Structured evidence review and drafting |
| Research | Linked encyclopedia source retrieval |
| Workflows | Configurable sequential operations |
| Documents | PDF and text analysis |
| Vision | Image understanding and OCR |
| Audio | Transcription and speech synthesis |
| Code | Programming assistance |
| Writing | Drafting and editing |
| Study | Educational assistance |
| Analytics | Local CSV calculations and AI interpretation |
| Model Catalog | Model metadata and capabilities |
| Evaluation Lab | Model and pipeline evaluation |
| Cost Governance | Provider policy and compute monitoring |
| LLMOps | Execution metadata and performance telemetry |
| Settings | Workspace and local storage controls |

Live availability depends on current
provider approvals, account limits and
model availability.

## Engineering Design

### Retrieval-Augmented Generation

Documents are divided into overlapping
passages and embedded using a dedicated
embedding model.

Compact vectors are persisted locally.
Questions are embedded and compared
against indexed passages using cosine
similarity.

Retrieved evidence is provided to the
generation model alongside source labels.

### Agentic Intelligence

The orchestration engine separates
planning, validated function selection,
deterministic tool execution and final
response generation.

Execution stages are recorded with
measured durations and outcomes.

### AI Evaluation

The Evaluation Lab compares models using
controlled fixtures and deterministic
scoring.

Retrieval and agent pipelines can also
be evaluated using known expected results.

Reports contain actual outputs and
measurements and can be exported as JSON.

### Security and Cost Governance

The application uses signed visitor
sessions, Turnstile, same-origin checks,
server-side secrets, atomic request
reservations, bounded model execution
and provider allowlisting.

The inference binding is protected by
an expiring provider approval policy,
a master kill switch, daily estimated
compute reserves and provider suspension
records.

The application targets free-tier
operation, but estimated compute budgets
are not exact provider billing caps.

## Repository Structure

```text
arqivo-ai/
  apps/
    api/
      migrations/
      src/
        models/
        providers/
        security/
        services/
        types/
        utils/
      tests/
    web/
      app/
      components/
      lib/
      public/
  docs/
  scripts/
  .github/
    workflows/
```

## Local Development

Install API dependencies and validate:

```bash
cd apps/api
npm ci
npm test
npm run typecheck
```

Apply local database migrations:

```bash
npx wrangler d1 migrations apply arqivo-ai-db --local
```

Install web dependencies and validate:

```bash
cd ../web
npm ci
npm run lint
npx tsc --noEmit
npm run build
```

Start the frontend:

```bash
npm run dev
```

Live inference requires the relevant
Cloudflare bindings, environment
configuration and approved models.

Never commit private environment files.

## Documentation

- [System architecture](docs/architecture.md)
- [Operations runbook](docs/operations.md)
- [Upgrade 1](docs/upgrade-1.md)
- [Upgrade 2](docs/upgrade-2.md)
- [Upgrade 3](docs/upgrade-3.md)
- [Upgrade 4](docs/upgrade-4.md)
- [Development history](docs/development-history.md)

## Responsible AI

Arqivo is an educational software
engineering demonstration.

Model outputs may be inaccurate.
Human review is required for important
decisions.

Use non-confidential demonstration data.

[Responsible AI and privacy](https://arqivo-ai.vercel.app/responsible-ai)

## Attribution

Built with Llama.

Arqivo integrates hosted third-party
models and open-source software.
Third-party components remain subject
to their respective licenses.

See the applicable provider documentation
before enabling any model.

## Project Status

v1.0.0 — Flagship Portfolio Release