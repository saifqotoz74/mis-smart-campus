import 'dart:convert';
import 'package:file_picker/file_picker.dart';

/// Picks one file and returns the fields the API wants: file_data (base64), file_mime, file_name.
/// Returns null when the user cancels. Throws a plain message when the file is not allowed.
/// This is the only file that imports file_picker. Tests replace [attachmentPicker].
const maxFileBytes = 300 * 1024;
const _mimes = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'pdf': 'application/pdf', 'txt': 'text/plain'};

String? mimeOf(String name) {
  final i = name.lastIndexOf('.');
  return i < 0 ? null : _mimes[name.substring(i + 1).toLowerCase()];
}

/// Error text for a file, or null when fine.
String? fileProblem(String name, int bytes) {
  if (mimeOf(name) == null) return 'Use a JPG, PNG, PDF or text file.';
  if (bytes > maxFileBytes) return 'This file is over 300 KB. Use a smaller file or a smaller photo.';
  return null;
}

Future<Map<String, String>?> Function() attachmentPicker = _pick;

Future<Map<String, String>?> _pick() async {
  final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: _mimes.keys.toList());
  if (f == null) return null;
  final bytes = await f.readAsBytes();
  final p = fileProblem(f.name, bytes.length);
  if (p != null) throw p;
  return {'file_data': base64Encode(bytes), 'file_mime': mimeOf(f.name)!, 'file_name': f.name};
}

/// Picks one CSV file and returns its text. Returns null when the user cancels.
/// Throws a plain message when the file is too large. Tests replace [csvPicker].
const maxCsvBytes = 400000;

String? csvFileProblem(int bytes) => bytes > maxCsvBytes ? 'This file is too large. Import up to 1000 rows at a time.' : null;

Future<String?> Function() csvPicker = _pickCsv;

Future<String?> _pickCsv() async {
  final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: ['csv', 'txt']);
  if (f == null) return null;
  final bytes = await f.readAsBytes();
  final p = csvFileProblem(bytes.length);
  if (p != null) throw p;
  return utf8.decode(bytes, allowMalformed: true);
}
