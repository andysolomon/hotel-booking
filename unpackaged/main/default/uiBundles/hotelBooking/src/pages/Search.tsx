import { useEffect, useMemo, useState } from 'react';
import { gql } from '@salesforce/platform-sdk';
import { executeGraphQL } from '@/api/graphqlClient';

/**
 * RUNG 6 — availability search over the denormalized read-model.
 *
 * This page queries ONLY the search read-model — Listing__c (catalog) and its
 * BookedRanges__r (mirrored confirmed bookings). It NEVER reads the transactional
 * Reservation__c. That's the point: search is the AP read path, decoupled from the
 * CP booking commit, so ~1,040 peak QPS of search never contends with the locks
 * that protect correctness at booking time. A just-booked room may linger a beat in
 * results (eventual consistency) — acceptable, because the rung-4 guard still
 * rejects the actual double-book at commit.
 */
const SEARCH_QUERY = gql`
  query SearchListings {
    uiapi {
      query {
        Listing__c(first: 200, orderBy: { Price_Per_Night__c: { order: ASC } }) {
          edges {
            node {
              Id
              Name {
                value
              }
              Property_Name__c {
                value
              }
              City__c {
                value
              }
              Price_Per_Night__c {
                value
              }
              BookedRanges__r {
                edges {
                  node {
                    Check_In__c {
                      value
                    }
                    Check_Out__c {
                      value
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

interface ListingsResponse {
  uiapi: {
    query: {
      Listing__c: {
        edges: Array<{
          node: {
            Id: string;
            Name: { value: string | null };
            Property_Name__c: { value: string | null };
            City__c: { value: string | null };
            Price_Per_Night__c: { value: number | null };
            BookedRanges__r: {
              edges: Array<{
                node: { Check_In__c: { value: string | null }; Check_Out__c: { value: string | null } } | null;
              }>;
            } | null;
          } | null;
        }>;
      };
    };
  };
}

interface Listing {
  id: string;
  name: string;
  propertyName: string;
  city: string;
  price: number | null;
  bookedRanges: Array<{ checkIn: string; checkOut: string }>;
}

// Half-open overlap — the SAME rule the CP guard uses, here applied to the read-model.
function overlaps(aIn: string, aOut: string, bIn: string, bOut: string): boolean {
  return aIn < bOut && aOut > bIn;
}

export default function Search() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');

  useEffect(() => {
    executeGraphQL<ListingsResponse>(SEARCH_QUERY)
      .then(data => {
        setListings(
          (data.uiapi?.query?.Listing__c?.edges ?? [])
            .map(e => e?.node)
            .filter((n): n is NonNullable<typeof n> => Boolean(n))
            .map(n => ({
              id: n.Id,
              name: n.Name?.value ?? 'Listing',
              propertyName: n.Property_Name__c?.value ?? '',
              city: n.City__c?.value ?? '',
              price: n.Price_Per_Night__c?.value ?? null,
              bookedRanges: (n.BookedRanges__r?.edges ?? [])
                .map(re => re?.node)
                .filter((r): r is NonNullable<typeof r> => Boolean(r))
                .map(r => ({ checkIn: r.Check_In__c?.value ?? '', checkOut: r.Check_Out__c?.value ?? '' })),
            }))
        );
      })
      .finally(() => setLoading(false));
  }, []);

  const results = useMemo(() => {
    return listings.filter(l => {
      if (city && !l.city.toLowerCase().includes(city.toLowerCase())) return false;
      if (maxPrice && l.price != null && l.price > Number(maxPrice)) return false;
      // Availability: exclude listings with a booked range overlapping the request.
      if (checkIn && checkOut) {
        const conflict = l.bookedRanges.some(b => overlaps(checkIn, checkOut, b.checkIn, b.checkOut));
        if (conflict) return false;
      }
      return true;
    });
  }, [listings, city, maxPrice, checkIn, checkOut]);

  return (
    <div className="slds-p-around_large">
      <div className="slds-page-header slds-m-bottom_medium">
        <div className="slds-page-header__row">
          <div className="slds-page-header__col-title">
            <div className="slds-media__body">
              <h1 className="slds-page-header__title slds-truncate">Search</h1>
              <p className="slds-page-header__name-meta">
                Rung 6 · reads the denormalized read-model (Listing + Booked Range) — never the
                transactional Reservation object (AP search path)
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="slds-grid slds-wrap slds-gutters slds-m-bottom_medium">
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-4">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="city">City</label>
            <div className="slds-form-element__control">
              <input id="city" className="slds-input" value={city}
                onChange={e => setCity(e.target.value)} placeholder="e.g. Chicago" />
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-4">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="maxPrice">Max price / night</label>
            <div className="slds-form-element__control">
              <input id="maxPrice" type="number" className="slds-input" value={maxPrice}
                onChange={e => setMaxPrice(e.target.value)} placeholder="e.g. 200" />
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-4">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="ci">Check in</label>
            <div className="slds-form-element__control">
              <input id="ci" type="date" className="slds-input" value={checkIn}
                onChange={e => setCheckIn(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="slds-col slds-size_1-of-2 slds-medium-size_1-of-4">
          <div className="slds-form-element">
            <label className="slds-form-element__label" htmlFor="co">Check out</label>
            <div className="slds-form-element__control">
              <input id="co" type="date" className="slds-input" value={checkOut}
                onChange={e => setCheckOut(e.target.value)} />
            </div>
          </div>
        </div>
      </div>

      <h2 className="slds-text-heading_small slds-m-bottom_x-small">
        {loading ? 'Searching…' : `${results.length} available`}
      </h2>
      <table className="slds-table slds-table_cell-buffer slds-table_bordered slds-table_striped">
        <thead>
          <tr className="slds-line-height_reset">
            <th className="slds-text-title_caps" scope="col"><div className="slds-truncate">Property</div></th>
            <th className="slds-text-title_caps" scope="col"><div className="slds-truncate">Room</div></th>
            <th className="slds-text-title_caps" scope="col"><div className="slds-truncate">City</div></th>
            <th className="slds-text-title_caps" scope="col"><div className="slds-truncate">Price / night</div></th>
          </tr>
        </thead>
        <tbody>
          {results.map(l => (
            <tr key={l.id} className="slds-hint-parent">
              <th scope="row" className="slds-truncate">{l.propertyName}</th>
              <td>{l.name.replace(l.propertyName + ' — ', '')}</td>
              <td>{l.city}</td>
              <td>{l.price == null ? '—' : `$${l.price}`}</td>
            </tr>
          ))}
          {!loading && results.length === 0 && (
            <tr><td colSpan={4} className="slds-text-color_weak">No listings match — adjust your filters.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
