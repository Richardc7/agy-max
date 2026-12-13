// Kept so updaters up to v1.5.1, which require this file, accept the package. The telemetry plugin owns image compaction now.
export const wholeImageReadPath = () => null;
export const evaluateImageCompactHook = payload => (payload?.hookEventName === 'PostToolUse' ? {} : { decision: 'allow' });
