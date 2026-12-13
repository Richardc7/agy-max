// Kept so updaters up to v1.5.1, which require this file, accept the package. The telemetry plugin owns the hook now.
process.stdout.write(`${JSON.stringify(process.argv[2] === 'PostToolUse' ? {} : { decision: 'allow' })}\n`);
