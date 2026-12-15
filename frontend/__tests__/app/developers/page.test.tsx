/**
 * @jest-environment jsdom
 */
import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';

import DevelopersPage, { metadata } from '@/app/developers/page';
import { MCP_ENDPOINT, QUICKSTARTS, TOOLS } from '@/lib/developers/content';

describe('/developers page', () => {
  it('has a single h1 and the section headings', () => {
    render(<DevelopersPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    for (const name of [
      /three read-only tools/i,
      /connect your client/i,
      /get a key/i,
      /plans and pricing/i,
      /frequently asked questions/i,
    ]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
  });

  it('names every tool and every quickstart client', () => {
    render(<DevelopersPage />);
    for (const tool of TOOLS) {
      expect(screen.getByRole('heading', { level: 3, name: tool.name })).toBeInTheDocument();
    }
    for (const qs of QUICKSTARTS) {
      expect(screen.getByRole('heading', { level: 3, name: qs.client })).toBeInTheDocument();
    }
  });

  it('points the key CTA at the MCP access section of settings', () => {
    render(<DevelopersPage />);
    const ctas = screen.getAllByRole('link', { name: /get an mcp key/i });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveAttribute('href', '/settings#mcp-access');
    expect(screen.getByRole('link', { name: /sign in to get your key/i })).toHaveAttribute(
      'href',
      '/settings#mcp-access',
    );
  });

  it('sends paid plans to the contact page', () => {
    render(<DevelopersPage />);
    expect(screen.getByRole('link', { name: /contact us about pro/i })).toHaveAttribute('href', '/contact');
    expect(screen.getByRole('link', { name: /contact us about enterprise/i })).toHaveAttribute(
      'href',
      '/contact',
    );
  });

  it('exports SEO metadata with a canonical URL', () => {
    expect(metadata.title).toMatch(/developers/i);
    expect(metadata.description).toMatch(/MCP/);
    expect(metadata.alternates?.canonical).toBe('/developers');
  });

  it('copies a snippet and announces it', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<DevelopersPage />);

    const block = screen.getByRole('region', { name: 'Cursor configuration' });
    expect(block).toHaveTextContent(MCP_ENDPOINT);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Cursor configuration' }));
    });

    expect(writeText).toHaveBeenCalledWith(QUICKSTARTS.find((q) => q.id === 'cursor')!.code);
    const statuses = screen.getAllByRole('status');
    expect(statuses.some((s) => within(s).queryByText('Cursor configuration copied'))).toBe(true);
  });
});
