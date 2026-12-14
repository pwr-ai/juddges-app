/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render } from '@testing-library/react';
import { SignUpForm } from '@/components/sign-up-form';
import { track } from '@/lib/analytics/track';

jest.mock('@/lib/analytics/track', () => ({ track: jest.fn() }));
jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithPassword: jest.fn() } }),
}));

const mockTrack = track as jest.MockedFunction<typeof track>;

describe('SignUpForm analytics', () => {
  beforeEach(() => mockTrack.mockReset());

  it('tracks auth_signup_started once on mount with no properties', () => {
    const { rerender } = render(<SignUpForm />);
    rerender(<SignUpForm />);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('auth_signup_started');
  });
});
