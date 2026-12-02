# Spec Delta

## MODIFIED Requirements

### Requirement: Worker session record

When a worker or coordinator session starts or is resumed in a project that has `.coord/`, the plugin SHALL record its session ID in `.coord/sessions/<session name>.id`, replacing any earlier record for that name. Session names that do not match the session name pattern SHALL be ignored.

#### Scenario: Worker starts or resumes

- **WHEN** a session running as the worker agent with session name `<project>-tester` starts or is resumed in an enabled project
- **THEN** `.coord/sessions/<project>-tester.id` holds that session's ID

#### Scenario: Coordinator starts

- **WHEN** the coordinator session `<project>-coordinator` starts in an enabled project
- **THEN** `.coord/sessions/<project>-coordinator.id` holds that session's ID, and the team recap is still added

#### Scenario: Unsafe or unrelated sessions

- **WHEN** the session is neither a worker nor a coordinator, the project has no `.coord/`, or the session name contains characters outside lowercase letters, digits and hyphens
- **THEN** no record is written
