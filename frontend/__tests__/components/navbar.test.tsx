/**
 * Tests for Navbar component
 *
 * @jest-environment jsdom
 */

import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';

import { Navbar } from '@/components/navbar';
import { useNavigationGuardStore } from '@/lib/store/navigationGuardStore';

// --- Mocks ---

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockRefresh = jest.fn();
let mockPathname = '/';
let mockParams: Record<string, string> = {};
let mockSearchParamsMap = new URLSearchParams();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    refresh: mockRefresh,
    prefetch: jest.fn(),
    forward: jest.fn(),
  }),
  usePathname: () => mockPathname,
  useParams: () => mockParams,
  useSearchParams: () => mockSearchParamsMap,
}));

// Mock AuthContext
const mockUser = { id: 'user-1', email: 'test@example.com' };
let currentUser: typeof mockUser | null = null;
let currentCollectionDetail: { id: string; name: string; description?: string } | null = null;
const mockSetCollectionDetail = jest.fn();

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: currentUser,
    loading: false,
    signOut: jest.fn(),
  }),
}));

// Real English strings, so assertions read what a user sees.
jest.mock('@/contexts/LanguageContext', () => {
  const { en } = jest.requireActual('@/lib/i18n/translations/en');
  const t = (key: string) =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], en) ?? key;
  return { useTranslation: () => ({ t }) };
});

jest.mock('@/contexts/CollectionDetailContext', () => ({
  useCollectionDetail: () => ({
    collectionDetail: currentCollectionDetail,
    setCollectionDetail: mockSetCollectionDetail,
  }),
}));

// Mock searchStore
let mockSearchType = 'standard';
jest.mock('@/lib/store/searchStore', () => ({
  useSearchStore: (selector: any) => selector({ searchType: mockSearchType }),
}));

// Mock UI components to simplify testing
jest.mock('@/components/ui/sidebar', () => ({
  SidebarTrigger: (props: any) => <button data-testid="sidebar-trigger" {...props}>Sidebar</button>,
}));

jest.mock('@/components/ui/popover', () => ({
  Popover: ({ children, ...props }: any) => <div data-testid="popover" {...props}>{children}</div>,
  PopoverTrigger: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  PopoverContent: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

jest.mock('@/components/ui/input', () => ({
  Input: (props: any) => <input {...props} />,
}));

jest.mock('@/lib/styles/components', () => ({
  VariantButton: ({ children, intent, icon: Icon, ...props }: any) => (
    <button {...props}>
      {Icon && <Icon className="w-4 h-4" />}
      {children}
    </button>
  ),
  UserAvatar: (props: any) => <div data-testid="user-avatar" {...props}>Avatar</div>,
  UserCard: (props: any) => <div data-testid="user-card" {...props}>UserCard</div>,
  Badge: ({ children, ...props }: any) => <span {...props}>{children}</span>,
}));

jest.mock('@/lib/styles/components/ai-badge', () => ({
  AIBadge: ({ text, ...props }: any) => <span data-testid="ai-badge" {...props}>{text}</span>,
}));

jest.mock('@/lib/styles/components/tooltip', () => ({
  Tooltip: ({ children }: any) => <>{children}</>,
  TooltipContent: ({ children }: any) => <span>{children}</span>,
  TooltipTrigger: ({ children }: any) => <>{children}</>,
  TooltipProvider: ({ children }: any) => <>{children}</>,
}));

jest.mock('@/lib/styles/components/save-to-collection-popover', () => ({
  SaveToCollectionPopover: () => <div data-testid="save-to-collection">Save</div>,
}));

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('next/link', () => {
  return function MockLink({ children, href, ...props }: any) {
    return <a href={href} {...props}>{children}</a>;
  };
});

// Mock lucide-react icons
jest.mock('lucide-react', () => {
  const icon = (props: any) => <svg {...props} />;
  return {
    X: icon,
    Trash2: icon,
    Pencil: icon,
    Printer: icon,
    FileText: icon,
    BookmarkPlus: icon,
    ExternalLink: icon,
    ArrowLeft: icon,
    MessageSquare: icon,
    FolderOpen: icon,
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/';
  useNavigationGuardStore.setState({ guard: null });
  mockParams = {};
  mockSearchParamsMap = new URLSearchParams();
  currentUser = null;
  currentCollectionDetail = null;
  mockSearchType = 'standard';
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    json: async () => ({}),
    text: async () => '',
  });
});

describe('Navbar', () => {
  describe('unauthenticated user', () => {
    beforeEach(() => {
      currentUser = null;
    });

    it('renders Login and Sign Up buttons', () => {
      render(<Navbar />);
      expect(screen.getByText('Login')).toBeInTheDocument();
      expect(screen.getByText('Sign Up')).toBeInTheDocument();
    });

    it('offers only public pages to guests', () => {
      render(<Navbar />);
      const nav = screen.getByRole('navigation', { name: 'Public pages' });
      expect(within(nav).getByText('Publications').closest('a')).toHaveAttribute('href', '/publications');
      expect(nav.querySelector('a[href="/changelog"]')).toBeNull();
    });

    // AC-4: header links to /blog and /onboarding
    it('AC-4 offers Blog and Getting started in the public nav', () => {
      render(<Navbar />);
      const nav = screen.getByRole('navigation', { name: 'Public pages' });
      expect(within(nav).getByText('Blog').closest('a')).toHaveAttribute('href', '/blog');
      expect(within(nav).getByText('Getting started').closest('a')).toHaveAttribute('href', '/onboarding');
    });

    it('renders About link', () => {
      render(<Navbar />);
      expect(screen.getByText('About')).toBeInTheDocument();
    });

    it('does not show sidebar trigger', () => {
      render(<Navbar />);
      expect(screen.queryByTestId('sidebar-trigger')).not.toBeInTheDocument();
    });

    it('navigates to /auth/login on Login click', async () => {
      const user = userEvent.setup();
      render(<Navbar />);

      await user.click(screen.getByText('Login'));
      expect(mockPush).toHaveBeenCalledWith('/auth/login');
    });

    it('defers Login navigation to a registered guard', async () => {
      const guard = jest.fn();
      useNavigationGuardStore.getState().register(guard);
      const user = userEvent.setup();
      render(<Navbar />);

      await user.click(screen.getByText('Login'));
      expect(mockPush).not.toHaveBeenCalled();
      guard.mock.calls[0][0]();
      expect(mockPush).toHaveBeenCalledWith('/auth/login');
    });

    it('navigates to /auth/sign-up on Sign Up click', async () => {
      const user = userEvent.setup();
      render(<Navbar />);

      await user.click(screen.getByText('Sign Up'));
      expect(mockPush).toHaveBeenCalledWith('/auth/sign-up');
    });
  });

  describe('authenticated user', () => {
    beforeEach(() => {
      currentUser = mockUser;
    });

    it('shows sidebar trigger', () => {
      render(<Navbar />);
      expect(screen.getByTestId('sidebar-trigger')).toBeInTheDocument();
    });

    it('shows user avatar', () => {
      render(<Navbar />);
      expect(screen.getByTestId('user-avatar')).toBeInTheDocument();
    });

    it('does not show Login/Sign Up buttons', () => {
      render(<Navbar />);
      expect(screen.queryByText('Login')).not.toBeInTheDocument();
      expect(screen.queryByText('Sign Up')).not.toBeInTheDocument();
    });
  });

  describe('page titles', () => {
    beforeEach(() => {
      currentUser = mockUser;
    });

    it('shows Dashboard title on /', () => {
      mockPathname = '/';
      render(<Navbar />);
      expect(screen.getByText('Dashboard')).toBeInTheDocument();
    });

    it('shows Assistant title on /chat', () => {
      mockPathname = '/chat';
      render(<Navbar />);
      expect(screen.getByText('Assistant')).toBeInTheDocument();
    });

    it('shows Search title on /search', () => {
      mockPathname = '/search';
      render(<Navbar />);
      expect(screen.getByText('Search')).toBeInTheDocument();
    });

    it('shows Collections title on /collections', () => {
      mockPathname = '/collections';
      render(<Navbar />);
      expect(screen.getByText('Collections')).toBeInTheDocument();
    });

    it('shows Collection Viewer on /collections/:id', () => {
      mockPathname = '/collections/123';
      mockParams = { id: '123' };
      render(<Navbar />);
      expect(screen.getByText('Collection Viewer')).toBeInTheDocument();
    });

    it('shows Schemas title on /schemas', () => {
      mockPathname = '/schemas';
      render(<Navbar />);
      expect(screen.getByText('Schemas')).toBeInTheDocument();
    });

    it('shows Precedent Finder title on /precedents', () => {
      mockPathname = '/precedents';
      render(<Navbar />);
      expect(screen.getByText('Precedent Finder')).toBeInTheDocument();
    });

    it('shows the Schemas title on the studio panel at /schemas/new', () => {
      mockPathname = '/schemas/new';
      render(<Navbar />);
      expect(screen.getByText('Schemas')).toBeInTheDocument();
      expect(screen.queryByText('Schema Studio')).not.toBeInTheDocument();
    });

    it('shows Configure extraction title on /extract', () => {
      mockPathname = '/extract';
      render(<Navbar />);
      expect(screen.getByText('Configure extraction')).toBeInTheDocument();
    });

    it('shows Extractions title on /extractions', () => {
      mockPathname = '/extractions';
      render(<Navbar />);
      expect(screen.getByText('Extractions')).toBeInTheDocument();
    });
  });

  describe('document page', () => {
    beforeEach(() => {
      currentUser = mockUser;
      mockPathname = '/documents/doc-123';
      mockParams = { id: 'doc-123' };
    });

    it('shows Document Viewer title', () => {
      render(<Navbar />);
      expect(screen.getByText('Document Viewer')).toBeInTheDocument();
    });

    it('fetches document metadata on mount', () => {
      render(<Navbar />);
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/documents/doc-123/metadata',
        expect.objectContaining({ cache: 'no-store' })
      );
    });
  });

  describe('collection detail page', () => {
    beforeEach(() => {
      currentUser = mockUser;
      mockPathname = '/collections/col-1';
      mockParams = { id: 'col-1' };
    });

    it('uses hydrated collection data without issuing a duplicate detail read', () => {
      currentCollectionDetail = {
        id: 'col-1',
        name: 'Hydrated collection',
      };
      render(<Navbar />);
      expect(screen.getByText('Hydrated collection')).toBeInTheDocument();
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('sticky header styling', () => {
    it('renders as a header element', () => {
      render(<Navbar />);
      const header = document.querySelector('header');
      expect(header).toBeInTheDocument();
    });

    it('has sticky positioning class', () => {
      render(<Navbar />);
      const header = document.querySelector('header');
      expect(header?.className).toContain('sticky');
      expect(header?.className).toContain('top-0');
    });
  });
});

describe('Navbar back button navigation guard', () => {
  beforeEach(() => {
    currentUser = mockUser;
    mockPathname = '/documents/doc-1';
    mockParams = { id: 'doc-1' };
    mockSearchParamsMap = new URLSearchParams('from=search');
  });

  it('navigates immediately when no guard is registered', async () => {
    const user = userEvent.setup();
    render(<Navbar />);
    await user.click(screen.getByRole('button', { name: 'Back to Search' }));
    expect(mockPush).toHaveBeenCalledWith('/search');
  });

  it('does not navigate while a guard is registered, and proceeds on confirm', async () => {
    const guard = jest.fn();
    useNavigationGuardStore.getState().register(guard);
    const user = userEvent.setup();
    render(<Navbar />);
    await user.click(screen.getByRole('button', { name: 'Back to Search' }));
    expect(mockPush).not.toHaveBeenCalled();
    expect(guard).toHaveBeenCalledTimes(1);
    guard.mock.calls[0][0]();
    expect(mockPush).toHaveBeenCalledWith('/search');
  });
});
