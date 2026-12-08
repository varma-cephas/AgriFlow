import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdminAuditLogsPage } from '../pages/admin/AdminAuditLogsPage';
import {
  adminAuditLogApi,
  type AdminAuditLogPagedResponse,
} from '../api/adminAuditLogApi';

vi.mock('../api/adminAuditLogApi', () => ({
  adminAuditLogApi: {
    getAuditLogs: vi.fn(),
    getRecentActivity: vi.fn(),
    getSecurityOverview: vi.fn(),
    getSignIns: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { userId: 1, fullName: 'Admin User', role: 'Admin', email: 'admin@agriflow.rw' },
    logout: vi.fn(),
  }),
}));

const sampleResponse: AdminAuditLogPagedResponse = {
  totalCount: 25,
  page: 1,
  pageSize: 20,
  items: [
    {
      id: 101,
      at: '2026-12-02T14:30:00Z',
      actorUserId: 1,
      actorName: 'Grace Mukamana',
      actorRole: 'Agent',
      onBehalfOfFarmerId: 4,
      onBehalfOfFarmName: 'Sunrise Farm',
      entity: 'SeedStock',
      entityId: '12',
      action: 'Updated seed stock',
      summary: 'Tomato · Roma: 12 kg → 8 kg',
      result: 'Success',
      severity: 'Info',
      ipAddress: '41.186.10.20',
    },
    {
      id: 100,
      at: '2026-12-02T13:15:00Z',
      actorUserId: 9,
      actorName: 'Thierry Habarugira',
      actorRole: 'Farmer',
      onBehalfOfFarmerId: null,
      onBehalfOfFarmName: null,
      entity: 'Listing',
      entityId: 'L-205',
      action: 'Publish listing blocked',
      summary: 'Unverified farms cannot publish listings',
      result: 'Blocked',
      severity: 'Warning',
      ipAddress: null,
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminAuditLogsPage />
    </MemoryRouter>
  );
}

describe('AdminAuditLogsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(adminAuditLogApi.getAuditLogs).mockResolvedValue(sampleResponse);
    vi.mocked(adminAuditLogApi.getSecurityOverview).mockResolvedValue({
      hours: 24,
      since: '2026-12-01T14:30:00Z',
      failedSignIns: 0,
      lockedAccounts: 0,
      criticalEvents: 0,
      warningEvents: 0,
      alerts: [],
    });
  });

  it('shows security alerts and filters the log to warnings and critical entries', async () => {
    vi.mocked(adminAuditLogApi.getSecurityOverview).mockResolvedValue({
      hours: 24,
      since: '2026-12-01T14:30:00Z',
      failedSignIns: 7,
      lockedAccounts: 1,
      criticalEvents: 1,
      warningEvents: 3,
      alerts: [
        {
          key: 'spray:203.0.113.9',
          type: 'ManyAccountsOneAddress',
          severity: 'Critical',
          title: 'One address trying many accounts',
          detail: '203.0.113.9 failed to sign in to 4 different accounts (7 attempts).',
          count: 7,
          firstSeen: '2026-12-02T10:00:00Z',
          lastSeen: '2026-12-02T10:05:00Z',
          userId: null,
          email: null,
          ipAddress: '203.0.113.9',
        },
      ],
    });
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('One address trying many accounts')).toBeInTheDocument();
    expect(screen.getByText(/failed to sign in to 4 different accounts/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /critical events/i }));

    await waitFor(() => {
      expect(adminAuditLogApi.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ severity: 'Alerts', page: 1 })
      );
    });
  });

  it('renders audit entries with proxy farm badges and result statuses', async () => {
    renderPage();

    const table = await screen.findByRole('table');
    const inTable = within(table);

    expect(inTable.getByText('Updated seed stock')).toBeInTheDocument();
    expect(inTable.getByText('Grace Mukamana')).toBeInTheDocument();
    expect(inTable.getByText('Sunrise Farm')).toBeInTheDocument();
    expect(inTable.getByText('Success')).toBeInTheDocument();

    expect(inTable.getByText('Publish listing blocked')).toBeInTheDocument();
    expect(inTable.getByText('Blocked')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–20 of 25')).toBeInTheDocument();
  });

  it('queries with updated filter parameters and resets to page 1 when filtering or searching', async () => {
    const user = userEvent.setup();
    renderPage();

    const table = await screen.findByRole('table');
    await within(table).findByText('Updated seed stock');

    await user.selectOptions(screen.getByLabelText('Result'), 'Blocked');

    await waitFor(() => {
      expect(adminAuditLogApi.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          result: 'Blocked',
          page: 1,
        })
      );
    });

    const searchInput = screen.getByLabelText('Search audit log');
    await user.type(searchInput, 'Roma');

    await waitFor(() => {
      expect(adminAuditLogApi.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: 'Roma',
          result: 'Blocked',
          page: 1,
        })
      );
    });

    await user.click(screen.getByRole('button', { name: /clear filters/i }));

    await waitFor(() => {
      expect(adminAuditLogApi.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: '',
          entity: '',
          role: '',
          result: '',
          page: 1,
        })
      );
    });
  });

  it('advances pages when clicking Next and disables Prev on page 1', async () => {
    const user = userEvent.setup();
    renderPage();

    const table = await screen.findByRole('table');
    await within(table).findByText('Updated seed stock');

    const prevButton = screen.getByRole('button', { name: /prev/i });
    const nextButton = screen.getByRole('button', { name: /next/i });

    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    await waitFor(() => {
      expect(adminAuditLogApi.getAuditLogs).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 })
      );
    });
  });

  it('displays an error message when the API call fails', async () => {
    vi.mocked(adminAuditLogApi.getAuditLogs).mockRejectedValueOnce(new Error('Network error'));

    renderPage();

    expect(await screen.findByText(/unable to load system audit logs/i)).toBeInTheDocument();
  });
});