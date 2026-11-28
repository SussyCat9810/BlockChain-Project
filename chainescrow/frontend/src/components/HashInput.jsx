/** Text box or file picker. The parent keeps { text, file } and hashes it with hashContent(). */
export default function HashInput({ value, onChange, placeholder, rows = 3 }) {
  return (
    <div className="hashinput">
      <textarea
        rows={rows}
        value={value.text}
        placeholder={placeholder}
        disabled={!!value.file}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
      />
      <div className="hashinput-file">
        {value.file ? (
          <>
            <span className="filename">{value.file.name}</span>
            <button type="button" className="link" onClick={() => onChange({ text: "", file: null })}>
              Remove file
            </button>
          </>
        ) : (
          <label className="link">
            Use a file instead
            <input
              type="file"
              hidden
              onChange={(e) => e.target.files[0] && onChange({ text: "", file: e.target.files[0] })}
            />
          </label>
        )}
      </div>
    </div>
  );
}
