import { studioServerMutators } from './communication-studio/server-mutators';
import { projectChatServerMutators } from './project-chat/server-mutators';
/**
 * Server-only mutator overrides — thin composition file.
 *
 * Each domain's overrides live in `src/zero/<domain>/server-mutators.ts`.
 * This file imports them all and composes the final `serverMutators` registry
 * dispatched by handleMutateRequest in the /api/mutate endpoint.
 */
import { defineMutators } from '@rocicorp/zero';
import { mutators } from './mutators';
import { groupServerMutators } from './groups/server-mutators';
import { eventServerMutators } from './events/server-mutators';
import { eventProtocolServerMutators } from './event-protocols/server-mutators';
import { amendmentServerMutators } from './amendments/server-mutators';
import { blogServerMutators } from './blogs/server-mutators';
import { agendaServerMutators } from './agendas/server-mutators';
import { electionServerMutators } from './elections/server-mutators';
import { voteServerMutators } from './votes/server-mutators';
import { todoServerMutators } from './todos/server-mutators';
import { paymentServerMutators } from './payments/server-mutators';
import { documentServerMutators } from './documents/server-mutators';
import { commonServerMutators } from './common/server-mutators';
import { statementServerMutators } from './statements/server-mutators';
import { votingPasswordServerMutators } from './voting-password/server-mutators';
import { accreditationServerMutators } from './accreditation/server-mutators';
import { messageServerMutators } from './messages/server-mutators';
import { networkServerMutators } from './network/server-mutators';
import { userServerMutators } from './users/server-mutators';

export const serverMutators = defineMutators(mutators, {
  groups: groupServerMutators,
  events: eventServerMutators,
  eventProtocols: eventProtocolServerMutators,
  amendments: amendmentServerMutators,
  blogs: blogServerMutators,
  agendas: agendaServerMutators,
  elections: electionServerMutators,
  votes: voteServerMutators,
  todos: todoServerMutators,
  payments: paymentServerMutators,
  documents: documentServerMutators,
  common: commonServerMutators,
  statements: statementServerMutators,
  messages: messageServerMutators,
  studio: studioServerMutators,
  projectChat: projectChatServerMutators,
  votingPassword: votingPasswordServerMutators,
  accreditation: accreditationServerMutators,
  network: networkServerMutators,
  users: userServerMutators,
});
