// No memory: the agent sees only the newest 20 messages.
export default () => ({ name: 'none', about: 'no memory, the newest 20 messages only', recall: async () => '' });
