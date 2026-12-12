import { useRef } from 'react';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';

// A visit / case bill line for dispensed medicines (same test as the server's).
export const isMedicineCharge = (charge) => Boolean(charge.sale) || /^Pharmacy PH-\d+ - /.test(charge.description);

// Keeps medicines that were typed in but not saved from being lost: they are not dispensed or billed.
// `unsaved` goes to PrescriptionSection; wrap anything that would throw the list away in `guard`.
export function useUnsavedMedicines() {
  const confirm = useConfirm();
  const toast = useToast();
  const unsaved = useRef(false);

  const guard = async (then) => {
    if (unsaved.current && !(await confirm({
      title: 'Unsaved medicines',
      message: 'Some medicines are not saved yet, so they will not be dispensed or billed.',
      confirmText: 'Discard them',
      cancelText: 'Go back',
      focusCancel: true
    }))) return;
    then();
  };
  const remind = () => {
    if (unsaved.current) toast('The medicines are not saved yet. Click Save Medicines to dispense and bill them.', 'error');
  };

  return { unsaved, guard, remind };
}
