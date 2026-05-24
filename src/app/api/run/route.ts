import { NextRequest } from 'next/server';
import { store } from '@/lib/store';
import { Prospect, AgentStep, RunDetails, ApolloSearchParams } from '@/types';

// Force dynamic execution for API routes
export const dynamic = 'force-dynamic';

function cleanJsonResponse(text: string): any {
  let cleaned = text.trim();
  // Strip markdown code fences if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(json)?\n/, '').replace(/\n```$/, '');
  }
  return JSON.parse(cleaned.trim());
}

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  // Setup streaming response
  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: any) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        const body = await req.json();
        const { icp, maxLeads = 10, apiKeys = {} } = body;

        // Apply strict limit to max leads
        const limitLeads = Math.min(Math.max(1, maxLeads), 15);

        // API Key Resolution (UI override or Environment Variables)
        const featherlessApiKey = apiKeys.featherlessApiKey || process.env.FEATHERLESS_API_KEY;
        const featherlessBaseUrl = apiKeys.featherlessBaseUrl || process.env.FEATHERLESS_BASE_URL || 'https://api.featherless.ai/v1';
        const featherlessModel = apiKeys.featherlessModel || process.env.FEATHERLESS_MODEL || 'moonshotai/Kimi-K2-Instruct';
        const apolloApiKey = apiKeys.apolloApiKey || process.env.APOLLO_API_KEY;

        const runId = Math.random().toString(36).substring(2, 15);
        const steps: AgentStep[] = [];
        const prospects: Prospect[] = [];

        const addStep = (type: any, message: string, metadata?: any) => {
          const step: AgentStep = {
            id: Math.random().toString(36).substring(2, 9),
            type,
            message,
            timestamp: new Date().toISOString(),
            metadata,
          };
          steps.push(step);
          sendEvent(type, step);
        };

        if (!featherlessApiKey) {
          throw new Error('Featherless API key is missing. Set it in Environment Variables or via Settings.');
        }

        if (!apolloApiKey) {
          throw new Error('Apollo.io API key is missing. Set it in Environment Variables or via Settings.');
        }

        // ==========================================
        // STEP 1: Parse ICP into Apollo parameters
        // ==========================================
        addStep('thinking', `Analyzing Ideal Customer Profile: "${icp}"...`);

        const parsingPrompt = `Analyze the user's Ideal Customer Profile (ICP) and map it into structured search criteria for the Apollo.io People Search API.
You MUST output a JSON object only. Do not add any text before or after.

Valid Employee Size Ranges ("organization_num_employees_ranges") - Select ONLY from these valid Apollo ranges:
["1-10", "11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001-10000", "10001+"]

ICP: "${icp}"

Output JSON Schema:
{
  "person_titles": ["CEO", "Founder", "VP of Sales"],
  "organization_num_employees_ranges": ["1-10", "11-50"],
  "person_locations": ["United States", "United Kingdom"],
  "q_organization_keyword_tags": ["webflow", "design", "agency"]
}`;

        let searchParams: ApolloSearchParams = {};
        try {
          const kimiResponse = await fetch(`${featherlessBaseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${featherlessApiKey}`,
            },
            body: JSON.stringify({
              model: featherlessModel,
              messages: [
                {
                  role: 'system',
                  content: 'You are an expert sales operations manager. Analyze the user\'s ICP and map it into structured search criteria for Apollo.io. You must return JSON only.',
                },
                {
                  role: 'user',
                  content: parsingPrompt,
                },
              ],
              response_format: { type: 'json_object' },
              temperature: 0.1,
            }),
          });

          if (!kimiResponse.ok) {
            const errText = await kimiResponse.text();
            throw new Error(`Featherless API Error: ${kimiResponse.status} - ${errText}`);
          }

          const responseData = await kimiResponse.json();
          const content = responseData.choices?.[0]?.message?.content || '{}';
          searchParams = cleanJsonResponse(content);
          
          addStep('thinking', 'ICP parsed successfully into search parameters.', searchParams);
        } catch (err: any) {
          throw new Error(`Failed parsing ICP with Kimi K2.6: ${err.message}`);
        }

        // ==========================================
        // STEP 2: Call Apollo People Search API
        // ==========================================
        addStep('searching', 'Querying Apollo.io Mixed People Database...', { searchParams });

        let apolloLeads: any[] = [];
        try {
          const apolloResponse = await fetch('https://api.apollo.io/v1/mixed_people/api_search', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-cache',
              'X-Api-Key': apolloApiKey,
            },
            body: JSON.stringify({
              person_titles: searchParams.person_titles || [],
              organization_num_employees_ranges: searchParams.organization_num_employees_ranges || [],
              person_locations: searchParams.person_locations || [],
              q_organization_keyword_tags: searchParams.q_organization_keyword_tags || [],
              page: 1,
              per_page: limitLeads + 5, // Fetch slightly more than needed in case we filter
            }),
          });

          if (!apolloResponse.ok) {
            const errText = await apolloResponse.text();
            throw new Error(`Apollo API Error: ${apolloResponse.status} - ${errText}`);
          }

          const apolloData = await apolloResponse.json();
          apolloLeads = apolloData.people || [];
          
          addStep('searching', `Apollo search completed. Found ${apolloLeads.length} total potential leads matching criteria.`, {
            count: apolloLeads.length,
          });
        } catch (err: any) {
          throw new Error(`Apollo.io search failed: ${err.message}`);
        }

        if (apolloLeads.length === 0) {
          addStep('searching', 'No prospects matching the filters were found. Try modifying the ICP description.');
          addStep('done', 'Analysis completed with 0 results.', { runId, prospects: [] });
          return;
        }

        // ==========================================
        // STEP 3: Score and Analyze Leads
        // ==========================================
        const leadsToProcess = apolloLeads.slice(0, limitLeads);
        addStep('scoring', `Starting sequential fit-scoring for top ${leadsToProcess.length} prospects...`, {
          total: leadsToProcess.length,
        });

        for (let i = 0; i < leadsToProcess.length; i++) {
          const lead = leadsToProcess[i];
          const companyName = lead.organization?.name || 'Unknown Company';
          const website = lead.organization?.website_url || lead.organization?.primary_domain || '';
          const name = lead.name || `${lead.first_name || ''} ${lead.last_name || ''}`.trim() || 'Anonymous';
          const title = lead.title || 'Executive';
          const linkedin = lead.linkedin_url || lead.organization?.linkedin_url || '';
          
          addStep('scoring', `Scoring lead ${i + 1}/${leadsToProcess.length}: ${name} (${title} @ ${companyName})...`);

          const scoringPrompt = `Evaluate if a professional contact fits the following Ideal Customer Profile (ICP). Be highly critical. Calculate a fit score from 0 to 100.
Write a concise, 1-line justification (max 120 chars) of why they fit (or why not) and a highly personalized suggested outreach opener based on their title and company.
You MUST output a JSON object only. Do not add any text before or after.

Ideal Customer Profile (ICP): "${icp}"

Lead Details:
- Name: ${name}
- Title: ${title}
- Company: ${companyName}
- Website/Domain: ${website}

Output JSON Format:
{
  "fit_score": 85,
  "explanation": "Matches the ICP perfectly as a CEO of a 25-person Webflow agency in the US.",
  "suggested_opener": "Hi ${lead.first_name || 'there'}, noticed your team at ${companyName} is doing some incredible work with Webflow design and wanted to reach out..."
}`;

          let scoredDetails = { fit_score: 50, explanation: 'Unable to parse fit details.', suggested_opener: `Hi ${lead.first_name || 'there'}, wanted to reach out regarding your work at ${companyName}.` };

          try {
            const kimiResponse = await fetch(`${featherlessBaseUrl}/chat/completions`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${featherlessApiKey}`,
              },
              body: JSON.stringify({
                model: featherlessModel,
                messages: [
                  {
                    role: 'system',
                    content: 'You are an elite B2B SDR manager. Evaluate if a lead fits the ICP. Return JSON only.',
                  },
                  {
                    role: 'user',
                    content: scoringPrompt,
                  },
                ],
                response_format: { type: 'json_object' },
                temperature: 0.2,
              }),
            });

            if (kimiResponse.ok) {
              const responseData = await kimiResponse.json();
              const content = responseData.choices?.[0]?.message?.content || '{}';
              const parsed = cleanJsonResponse(content);
              scoredDetails = {
                fit_score: typeof parsed.fit_score === 'number' ? parsed.fit_score : 50,
                explanation: parsed.explanation || 'No explanation provided.',
                suggested_opener: parsed.suggested_opener || `Hi ${lead.first_name || 'there'}, wanted to reach out regarding your work at ${companyName}.`,
              };
            }
          } catch (err: any) {
            console.error(`Error scoring lead ${name}:`, err);
            // Don't fail the whole run, just degrade gracefully
            scoredDetails.explanation = `Fit analysis bypassed due to error: ${err.message}`;
          }

          const prospect: Prospect = {
            id: lead.id || Math.random().toString(36).substring(2, 9),
            name,
            firstName: lead.first_name || '',
            lastName: lead.last_name || '',
            title,
            company: companyName,
            website,
            email: lead.email || (website ? `info@${website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}` : ''),
            fitScore: scoredDetails.fit_score,
            explanation: scoredDetails.explanation,
            suggestedOpener: scoredDetails.suggested_opener,
            linkedinUrl: linkedin,
          };

          prospects.push(prospect);

          // Emit a live 'scoring_update' event to populate the UI live!
          sendEvent('scoring_update', {
            index: i + 1,
            total: leadsToProcess.length,
            prospect,
          });
        }

        // ==========================================
        // STEP 4: Complete Run & Persist in Memory
        // ==========================================
        // Sort prospects by fit score descending
        prospects.sort((a, b) => b.fitScore - a.fitScore);

        const runDetails: RunDetails = {
          id: runId,
          icp,
          prospects,
          steps,
          createdAt: new Date().toISOString(),
        };

        // Cache the completed run
        store.set(runId, runDetails);

        addStep('done', `Successfully analyzed and scored ${prospects.length} leads. Ready for export!`, {
          runId,
          prospects,
        });

      } catch (err: any) {
        console.error('Run route handler crashed:', err);
        sendEvent('error', { message: err.message || 'An error occurred during the run.' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}
