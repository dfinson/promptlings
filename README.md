<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/cohortex-logo.svg">
  <img src="docs/assets/cohortex-logo-light.svg" alt="CohorteX" width="460">
</picture>

**Collective intelligence. Engineered execution.**

An agentic engineering platform for orchestrating autonomous agents, reusable skills and end-to-end software delivery.

[Documentation](https://dfinson.github.io/cohortex/) | [Installation](https://dfinson.github.io/cohortex/installation/) | [Agents and skills](https://dfinson.github.io/cohortex/agents-and-skills/) | [Contribute](docs/contributing.md)

## Install

Use your coding assistant on Windows, macOS or Linux with [Node.js 22.20 or later](https://nodejs.org/).

```shell
npx cohortex
```

Read the printed plan and approve it. The installer sets up agents, bundled skills, supporting tools and Basic Memory. Restart your terminal and assistant when it finishes.

Run the same command to update or repair your installation. [The installation guide](https://dfinson.github.io/cohortex/installation/) covers supported systems, agent selection, unattended setup and memory settings.

## Choose an agent

- **[Sparring Partner](agents/reasoning/sparring-partner.agent.md)** reviews changes and investigates technical problems.
- **[the-nitcracker](agents/code-review/the-nitcracker.agent.md)** turns a review into an explanation and ready-to-post comments.
- **[Memory Manager](agents/context/memory-manager.agent.md)** preserves context and retrieves earlier decisions.
- **[Spec Master](agents/orchestration/spec-master.agent.md)** develops specifications with contextual review.
- **[Factory](agents/orchestration/factory.agent.md)** delivers approved changes through implementation, review and pull requests.
- **[Foreman](agents/orchestration/foreman.agent.md)** coordinates your engineering day across independent sessions.
- **[Experiment Director](agents/orchestration/experiment-director.agent.md)** compares prompts, skills, agents and workflows.
- **[Technical Demo](agents/media/technical-demo.agent.md)** produces evidence-led technical films.
- **[Interactive Presentation](agents/media/interactive-presentation.agent.md)** builds guided live experiences and presenter scripts.
- **[Artifact Inspector](agents/maintenance/artifact-inspector.agent.md)** inspects contributed instructions for maintainers.

Select an agent in your assistant and give it a task:

```text
Sparring Partner: Review this branch against origin/main.
Spec Master: Develop a specification for this change before implementation.
Memory Manager: Save the decisions and unfinished work from this session.
```

Agents load [skills](skills/) for focused methods such as investigation, acceptance journeys, technical illustration and remote execution. [Browse agents and skills by task.](https://dfinson.github.io/cohortex/agents-and-skills/)

## Contribute

Create an agent, improve a skill or contribute a change. [The repository contributor guide](docs/contributing.md) covers authoring, existing checks and administrator release procedures.
