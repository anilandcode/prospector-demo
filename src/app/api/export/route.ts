import { NextRequest } from 'next/server';
import { store } from '@/lib/store';

export const dynamic = 'force-dynamic';

function escapeCsv(val: string): string {
  if (!val) return '';
  const stringified = String(val);
  const cleaned = stringified.replace(/"/g, '""');
  if (cleaned.includes(',') || cleaned.includes('"') || cleaned.includes('\n') || cleaned.includes('\r')) {
    return `"${cleaned}"`;
  }
  return cleaned;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const runId = searchParams.get('runId');

    if (!runId) {
      return new Response('Missing runId parameter', { status: 400 });
    }

    const run = store.get(runId);
    if (!run) {
      return new Response('Run not found or expired', { status: 404 });
    }

    const prospects = run.prospects || [];

    // Define CSV Headers
    const headers = [
      'Name',
      'Title',
      'Company',
      'Website',
      'Email',
      'LinkedIn URL',
      'Fit Score',
      'Fit Reason',
      'Suggested Opener',
    ];

    // Build CSV Content
    let csvContent = headers.join(',') + '\n';

    for (const prospect of prospects) {
      const row = [
        escapeCsv(prospect.name),
        escapeCsv(prospect.title),
        escapeCsv(prospect.company),
        escapeCsv(prospect.website || ''),
        escapeCsv(prospect.email || ''),
        escapeCsv(prospect.linkedinUrl || ''),
        escapeCsv(String(prospect.fitScore)),
        escapeCsv(prospect.explanation),
        escapeCsv(prospect.suggestedOpener),
      ];
      csvContent += row.join(',') + '\n';
    }

    // Format download file name
    const safeIcpName = run.icp
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .substring(0, 30);
    const filename = `prospector_${safeIcpName || 'leads'}_${runId}.csv`;

    return new Response(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache',
      },
    });

  } catch (err: any) {
    console.error('Error generating CSV export:', err);
    return new Response(`Export failed: ${err.message}`, { status: 500 });
  }
}
