export interface Prospect {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  title: string;
  company: string;
  website?: string;
  email?: string;
  fitScore: number;
  explanation: string;
  suggestedOpener: string;
  linkedinUrl?: string;
}

export type AgentStepType = 'thinking' | 'searching' | 'scoring' | 'done' | 'error';

export interface AgentStep {
  id: string;
  type: AgentStepType;
  message: string;
  timestamp: string;
  metadata?: any;
}

export interface RunDetails {
  id: string;
  icp: string;
  prospects: Prospect[];
  steps: AgentStep[];
  createdAt: string;
}

export interface ApolloSearchParams {
  person_titles?: string[];
  organization_num_employees_ranges?: string[];
  person_locations?: string[];
  q_organization_keyword_tags?: string[];
}
