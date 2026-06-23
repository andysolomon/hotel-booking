import { useEffect, useState } from 'react';
import { gql } from '@salesforce/platform-sdk';
import { executeGraphQL, executeGraphQLMutation } from '@/api/graphqlClient';

/**
 * RUNG 2 — naive reservation write.
 *
 * Creates a Reservation__c for a specific room + date range via a UI-API GraphQL
 * MUTATION, with **NO concurrency / overlap control**. It works — and is unsafe:
 * two guests can book the same room for overlapping dates and both succeed.
 * Rung 3 reproduces that race; rung 4 fixes it with Apex SELECT ... FOR UPDATE.
 *
 * Also demonstrates READ-YOUR-WRITES: mutations don't touch the SDK cache, so
 * after booking we re-query the reservations list with cacheControl 'no-cache'
 * (the cache-control mechanism) — otherwise the new booking wouldn't show.
 */

// --- rooms to choose from (Room -> parent Property via Property__r) ---
const ROOMS_QUERY = gql`
  query RoomsForBooking {
    uiapi {
      query {
        Room__c(first: 100, orderBy: { Name: { order: ASC } }) {
          edges {
            node {
              Id
              Name {
                value
              }
              Price_Per_Night__c {
                value
              }
              Property__r {
                Name {
                  value
                }
                City__c {
                  value
                }
              }
            }
          }
        }
      }
    }
  }
`;

// --- recent reservations (the read-your-writes target) ---
const RESERVATIONS_QUERY = gql`
  query RecentReservations {
    uiapi {
      query {
        Reservation__c(first: 20, orderBy: { CreatedDate: { order: DESC } }) {
          edges {
            node {
              Id
              Name {
                value
              }
              Status__c {
                value
              }
              Check_In__c {
                value
              }
              Check_Out__c {
                value
              }
              Total_Price__c {
                value
              }
              Room__r {
                Name {
                  value
                }
              }
            }
          }
        }
      }
    }
  }
`;

// --- the naive create. NO overlap check anywhere. ---
const CREATE_RESERVATION = gql`
  mutation CreateReservation($input: Reservation__cCreateInput!) {
    uiapi {
      Reservation__cCreate(input: $input) {
        Record {
          Id
          Name {
            value
          }
        }
      }
    }
  }
`;

interface RoomOption {
  id: string;
  name: string;
  price: number | null;
  propertyName: string;
}
interface ReservationRow {
  id: string;
  name: string;
  status: string | null;
  checkIn: string | null;
  checkOut: string | null;
  total: number | null;
  roomName: string | null;
}

// Response shapes (hand-typed; codegen can generate these from the gql tags).
interface RoomsResponse {
  uiapi: {
    query: {
      Room__c: {
        edges: Array<{
          node: {
            Id: string;
            Name: { value: string | null };
            Price_Per_Night__c: { value: number | null };
            Property__r: { Name: { value: string | null }; City__c: { value: string | null } } | null;
          } | null;
        }>;
      };
    };
  };
}
interface ReservationsResponse {
  uiapi: {
    query: {
      Reservation__c: {
        edges: Array<{
          node: {
            Id: string;
            Name: { value: string | null };
            Status__c: { value: string | null };
            Check_In__c: { value: string | null };
            Check_Out__c: { value: string | null };
            Total_Price__c: { value: number | null };
            Room__r: { Name: { value: string | null } } | null;
          } | null;
        }>;
      };
    };
  };
}
interface CreateResponse {
  uiapi: { Reservation__cCreate: { Record: { Id: string; Name: { value: string | null } } } };
}

function nightsBetween(checkIn: string, checkOut: string): number {
  const ms = new Date(checkOut).getTime() - new Date(checkIn).getTime();
  return Math.round(ms / 86_400_000);
}

export default function Book() {
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [reservations, setReservations] = useState<ReservationRow[]>([]);
  const [roomId, setRoomId] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string }>();

  // Load rooms (cacheable) + reservations (force fresh) on mount.
  useEffect(() => {
    void loadRooms();
    void loadReservations();
  }, []);

  async function loadRooms() {
    const data = await executeGraphQL<RoomsResponse>(ROOMS_QUERY);
    setRooms(
      (data.uiapi?.query?.Room__c?.edges ?? [])
        .map(e => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map(n => ({
          id: n.Id,
          name: n.Name?.value ?? 'Room',
          price: n.Price_Per_Night__c?.value ?? null,
          propertyName: n.Property__r?.Name?.value ?? 'Property',
        }))
    );
  }

  // read-your-writes: 'no-cache' guarantees the freshly created reservation appears.
  async function loadReservations() {
    const data = await executeGraphQL<ReservationsResponse>(
      RESERVATIONS_QUERY,
      undefined,
      'no-cache'
    );
    setReservations(
      (data.uiapi?.query?.Reservation__c?.edges ?? [])
        .map(e => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map(n => ({
          id: n.Id,
          name: n.Name?.value ?? '',
          status: n.Status__c?.value ?? null,
          checkIn: n.Check_In__c?.value ?? null,
          checkOut: n.Check_Out__c?.value ?? null,
          total: n.Total_Price__c?.value ?? null,
          roomName: n.Room__r?.Name?.value ?? null,
        }))
    );
  }

  const selectedRoom = rooms.find(r => r.id === roomId);
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const total = selectedRoom?.price != null && nights > 0 ? selectedRoom.price * nights : null;

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setMessage(undefined);

    // Client-side sanity only — NOT a concurrency guard (that's rung 4, server-side).
    if (!roomId || !checkIn || !checkOut) {
      setMessage({ kind: 'err', text: 'Pick a room and both dates.' });
      return;
    }
    if (nights <= 0) {
      setMessage({ kind: 'err', text: 'Check-out must be after check-in.' });
      return;
    }

    setSubmitting(true);
    try {
      const result = await executeGraphQLMutation<CreateResponse>(CREATE_RESERVATION, {
        input: {
          Reservation__c: {
            Room__c: roomId,
            Check_In__c: checkIn,
            Check_Out__c: checkOut,
            Status__c: 'Confirmed',
            Total_Price__c: total,
          },
        },
      });
      const num = result.uiapi.Reservation__cCreate.Record.Name?.value ?? 'created';
      setMessage({ kind: 'ok', text: `Booked ${num} — ${nights} night(s), $${total}.` });
      // read-your-writes: re-pull the list so the new booking is visible.
      await loadReservations();
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Booking failed' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="slds-p-around_large">
      <div className="slds-page-header slds-m-bottom_medium">
        <div className="slds-page-header__row">
          <div className="slds-page-header__col-title">
            <div className="slds-media__body">
              <h1 className="slds-page-header__title slds-truncate">Book a Room</h1>
              <p className="slds-page-header__name-meta">
                Rung 4 · overlap-guarded — an Apex trigger locks the parent room
                (SELECT … FOR UPDATE) and rejects double-bookings
              </p>
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleBook} className="slds-grid slds-wrap slds-gutters slds-m-bottom_medium">
        <div className="slds-col slds-size_1-of-1 slds-medium-size_2-of-5">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="room">
              Room
            </label>
            <div className="slds-form-element__control">
              <div className="slds-select_container">
                <select
                  id="room"
                  className="slds-select"
                  value={roomId}
                  onChange={e => setRoomId(e.target.value)}
                >
                  <option value="">Select a room…</option>
                  {rooms.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.propertyName} — {r.name} {r.price != null ? `($${r.price}/night)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-5">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="checkIn">
              Check in
            </label>
            <div className="slds-form-element__control">
              <input
                id="checkIn"
                type="date"
                className="slds-input"
                value={checkIn}
                onChange={e => setCheckIn(e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-5">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="checkOut">
              Check out
            </label>
            <div className="slds-form-element__control">
              <input
                id="checkOut"
                type="date"
                className="slds-input"
                value={checkOut}
                onChange={e => setCheckOut(e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-1 slds-grid slds-grid_vertical-align-end slds-gutters_direct">
          <div className="slds-form-element">
            <button type="submit" disabled={submitting} className="slds-button slds-button_brand">
              {submitting ? 'Booking…' : 'Book'}
            </button>
          </div>
          {total != null && (
            <span className="slds-align-middle slds-m-left_small slds-text-body_small slds-text-color_weak">
              {nights} night(s) × ${selectedRoom?.price} = <strong>${total}</strong>
            </span>
          )}
        </div>
      </form>

      {message && (
        <div
          className={`slds-scoped-notification slds-media slds-media_center slds-m-bottom_medium slds-theme_${
            message.kind === 'ok' ? 'success' : 'error'
          }`}
          role="status"
        >
          <div className="slds-media__body">{message.text}</div>
        </div>
      )}

      <h2 className="slds-text-heading_small slds-m-bottom_x-small">
        Recent reservations ({reservations.length})
      </h2>
      <table className="slds-table slds-table_cell-buffer slds-table_bordered slds-table_striped">
        <thead>
          <tr className="slds-line-height_reset">
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Reservation</div>
            </th>
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Room</div>
            </th>
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Check in</div>
            </th>
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Check out</div>
            </th>
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Status</div>
            </th>
            <th className="slds-text-title_caps" scope="col">
              <div className="slds-truncate">Total</div>
            </th>
          </tr>
        </thead>
        <tbody>
          {reservations.map(r => (
            <tr key={r.id} className="slds-hint-parent">
              <th scope="row" className="slds-truncate slds-text-font_monospace">
                {r.name}
              </th>
              <td>{r.roomName ?? '—'}</td>
              <td>{r.checkIn ?? '—'}</td>
              <td>{r.checkOut ?? '—'}</td>
              <td>{r.status ?? '—'}</td>
              <td>{r.total == null ? '—' : `$${r.total}`}</td>
            </tr>
          ))}
          {reservations.length === 0 && (
            <tr>
              <td colSpan={6} className="slds-text-color_weak">
                No reservations yet — book one above.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
