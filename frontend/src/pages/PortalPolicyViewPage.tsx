import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, Lock, Shield } from 'lucide-react';
import {
  fetchPortalPolicies,
  type PortalPolicyDocument,
} from '../services/backendApiClient';

export function PortalPolicyViewPage({ type }: { type: 'privacy' | 'usage' }) {
  const [policy, setPolicy] = useState<PortalPolicyDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchPortalPolicies()
      .then(setPolicy)
      .catch((err) =>
        setError(
          err instanceof Error ? err.message : 'Unable to load portal policy'
        )
      );
  }, []);

  return (
    <div className="wg-grid-bg flex min-h-screen flex-col items-center bg-[#050814] px-4 py-8 text-slate-100">
      <main className="wg-panel w-full max-w-2xl rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-emerald-400" />
            <div>
              <p className="font-mono text-[11px] text-emerald-300">
                WIFI GUARD · {policy?.policyVersion ?? 'v1.2.0'}
              </p>
              <h1 className="flex items-center gap-2 text-lg font-semibold text-white">
                {type === 'privacy' ? (
                  <>
                    <Lock className="h-4 w-4 text-sky-400" /> Privacy Policy
                  </>
                ) : (
                  <>
                    <FileText className="h-4 w-4 text-emerald-400" /> Network Usage Policy
                  </>
                )}
              </h1>
            </div>
          </div>

          <Link
            to="/portal"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Portal
          </Link>
        </div>

        {error && (
          <p className="mt-4 text-xs text-rose-300">
            Unable to load policy from backend: {error}
          </p>
        )}

        {policy && type === 'privacy' && (
          <div className="mt-5 space-y-4 text-xs leading-relaxed text-slate-300">
            <section>
              <h2 className="font-semibold text-white">
                1. What Network Information Is Collected
              </h2>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {policy.privacyPolicy.collectedInformation.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                2. Why Connection Information Is Collected
              </h2>
              <p className="mt-1">{policy.privacyPolicy.purposeOfCollection}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">3. Record Retention</h2>
              <p className="mt-1">{policy.privacyPolicy.retentionNotice}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">4. Who Can Access Records</h2>
              <p className="mt-1">{policy.privacyPolicy.accessScope}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                5. Requesting Information &amp; Administrator Contact
              </h2>
              <p className="mt-1">{policy.privacyPolicy.userRightsAndRequests}</p>
              <p className="mt-1 font-mono text-sky-300">
                Administrator Contact: {policy.privacyPolicy.administratorContact}
              </p>
            </section>
          </div>
        )}

        {policy && type === 'usage' && (
          <div className="mt-5 space-y-4 text-xs leading-relaxed text-slate-300">
            <section>
              <h2 className="font-semibold text-white">1. Authorized Network Usage</h2>
              <p className="mt-1">{policy.networkUsagePolicy.authorizedUse}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                2. Prohibited Illegal Activities
              </h2>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {policy.networkUsagePolicy.prohibitedActivities.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                3. Network Abuse Prevention &amp; Fair Usage
              </h2>
              <p className="mt-1">{policy.networkUsagePolicy.abusePrevention}</p>
              <p className="mt-1">{policy.networkUsagePolicy.fairUsage}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                4. Security Monitoring Disclosure
              </h2>
              <p className="mt-1">{policy.networkUsagePolicy.monitoringDisclosure}</p>
            </section>
            <section>
              <h2 className="font-semibold text-white">
                5. Acceptable Device Usage &amp; Session Termination
              </h2>
              <p className="mt-1">
                {policy.networkUsagePolicy.acceptableDeviceUsage}
              </p>
              <p className="mt-1">
                {policy.networkUsagePolicy.terminationConditions}
              </p>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
