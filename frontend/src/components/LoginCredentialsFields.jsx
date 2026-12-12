import PasswordInput from './PasswordInput';

// Username + password for the login account created alongside a doctor/nurse.
// On edit, leaving the password blank keeps the current one.
export default function LoginCredentialsFields({ form, setForm, isEdit }) {
  return (
    <>
      <div className="form-section-title">Login Details</div>
      <div className="form-grid">
        <div>
          <label>Username</label>
          <input
            required
            autoComplete="off"
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value.replace(/\s/g, '') })}
            placeholder="Used to sign in"
          />
        </div>
        <div>
          <label>{isEdit ? 'New Password' : 'Password'}</label>
          <PasswordInput
            required={!isEdit}
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder={isEdit ? 'Unchanged' : 'Minimum 6 characters'}
          />
        </div>
      </div>
    </>
  );
}
