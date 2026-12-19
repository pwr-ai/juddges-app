/**
 * @jest-environment jsdom
 */

import { render, screen } from '@testing-library/react';

import PublicationsPage, { metadata } from '@/app/publications/page';
import {
  partnerPublications,
  publications as projectPublications,
} from '@/lib/project-content';

describe('PublicationsPage (static, #762)', () => {
  it('renders every verified project and partner publication', () => {
    render(<PublicationsPage />);

    expect(screen.getByRole('heading', { level: 1, name: 'Publications' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Project publications' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Partner publications' })).toBeInTheDocument();

    for (const publication of [...projectPublications, ...partnerPublications]) {
      const link = screen.getByRole('link', { name: publication.title });
      expect(link).toHaveAttribute('href', publication.url);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });

  it('links the canonical Bridging AI and Law record', () => {
    render(<PublicationsPage />);

    expect(screen.getByRole('link', { name: /Bridging AI and Law/ })).toHaveAttribute(
      'href',
      'https://openreview.net/forum?id=hWjsyTSWrY',
    );
  });

  it('has no database catalog, admin entry point or unrelated papers', () => {
    render(<PublicationsPage />);

    // AppLayoutWrapper already provides the page's <main> landmark.
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(screen.queryByText('Manage Publications')).not.toBeInTheDocument();
    expect(screen.queryByText('No publications available')).not.toBeInTheDocument();
    expect(screen.queryByText(/Filter & Sort/)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/FactSelfCheck/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Unseen Influence/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Illusion of Progress/)).not.toBeInTheDocument();
  });

  it('exports SEO metadata with a canonical URL', () => {
    expect(metadata.title).toBe('Publications');
    expect(metadata.description).toMatch(/JuDDGES project/);
    expect(metadata.alternates?.canonical).toBe('/publications');
    expect(metadata.openGraph?.url).toBe('/publications');
  });
});
