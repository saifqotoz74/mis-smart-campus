import 'package:flutter/material.dart';
import '../api.dart';
import '../i18n.dart';
import '../ui.dart';
import 'branch_field.dart';

bool canManageStock(String? role) => role == 'super_admin' || role == 'branch_admin';

/// Error text for a new inventory item, or null when fine.
String? itemProblem(String sku, String name, String qty, String reorder) {
  if (sku.trim().isEmpty) return t('Enter the SKU.');
  if (name.trim().isEmpty) return t('Enter the name.');
  for (final v in [qty, reorder]) {
    if (v.trim().isEmpty) continue;
    final n = int.tryParse(v.trim());
    if (n == null || n < 0) return t('Quantities are whole numbers, zero or more.');
  }
  return null;
}

/// Error text for a new supplier, or null when fine.
String? supplierProblem(String name, String email) {
  if (name.trim().isEmpty) return t('Enter the supplier name.');
  final e = email.trim();
  if (e.isNotEmpty && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(e)) return t('That email does not look right.');
  return null;
}

InputDecoration _deco(String l) => InputDecoration(labelText: t(l), border: const OutlineInputBorder(), filled: true, fillColor: Colors.white);

class NewItemScreen extends StatefulWidget {
  const NewItemScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewItemScreen> createState() => _NewItemScreenState();
}

class _NewItemScreenState extends State<NewItemScreen> {
  final sku = TextEditingController(), name = TextEditingController(), category = TextEditingController(), unit = TextEditingController(), qty = TextEditingController(), reorder = TextEditingController(), location = TextEditingController();
  int? branch;
  String? err;
  bool busy = false;

  @override
  void dispose() {
    for (final c in [sku, name, category, unit, qty, reorder, location]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    final p = itemProblem(sku.text, name.text, qty.text, reorder.text);
    if (p != null) return setState(() => err = p);
    if (needsBranch(widget.api) && branch == null) return setState(() => err = t('Pick a branch.'));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/inventory/items', body: {
        'sku': sku.text.trim(),
        'name': name.text.trim(),
        'category': category.text.trim(),
        'unit': unit.text.trim(),
        'qty': qty.text.trim().isEmpty ? 0 : int.parse(qty.text.trim()),
        'reorder_level': reorder.text.trim().isEmpty ? 0 : int.parse(reorder.text.trim()),
        'location': location.text.trim(),
        if (branch != null) 'branch_id': branch,
      });
      if (mounted) {
        showMsg(context, t('Item added.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Widget gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 12), child: w);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New item'))),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          BranchField(api: widget.api, value: branch, onChanged: (v) => setState(() => branch = v)),
          gap(TextField(controller: sku, maxLength: 30, decoration: _deco('SKU'))),
          gap(TextField(controller: name, maxLength: 100, decoration: _deco('Name'))),
          gap(TextField(controller: category, maxLength: 40, decoration: _deco('Category'))),
          gap(Row(children: [
            Expanded(child: TextField(controller: unit, maxLength: 20, decoration: _deco('Unit (pcs, box...)'))),
            const SizedBox(width: 12),
            Expanded(child: TextField(controller: location, maxLength: 60, decoration: _deco('Location'))),
          ])),
          gap(Row(children: [
            Expanded(child: TextField(controller: qty, keyboardType: TextInputType.number, decoration: _deco('Opening stock'))),
            const SizedBox(width: 12),
            Expanded(child: TextField(controller: reorder, keyboardType: TextInputType.number, decoration: _deco('Reorder level'))),
          ])),
          if (err != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(err!, style: const TextStyle(color: badColor))),
          SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : save, child: Text(t('Save item')))),
        ]),
      );
}

class NewSupplierScreen extends StatefulWidget {
  const NewSupplierScreen({super.key, required this.api});
  final Api api;
  @override
  State<NewSupplierScreen> createState() => _NewSupplierScreenState();
}

class _NewSupplierScreenState extends State<NewSupplierScreen> {
  final name = TextEditingController(), contact = TextEditingController(), phone = TextEditingController(), email = TextEditingController();
  int? branch;
  String? err;
  bool busy = false;

  @override
  void dispose() {
    for (final c in [name, contact, phone, email]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    final p = supplierProblem(name.text, email.text);
    if (p != null) return setState(() => err = p);
    if (needsBranch(widget.api) && branch == null) return setState(() => err = t('Pick a branch.'));
    setState(() {
      busy = true;
      err = null;
    });
    try {
      await widget.api.call('POST', '/suppliers', body: {'name': name.text.trim(), 'contact': contact.text.trim(), 'phone': phone.text.trim(), 'email': email.text.trim(), if (branch != null) 'branch_id': branch});
      if (mounted) {
        showMsg(context, t('Supplier added.'));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() {
        busy = false;
        err = niceError(e);
      });
    }
  }

  Widget gap(Widget w) => Padding(padding: const EdgeInsets.only(bottom: 12), child: w);

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(t('New supplier'))),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          BranchField(api: widget.api, value: branch, onChanged: (v) => setState(() => branch = v)),
          gap(TextField(controller: name, maxLength: 100, decoration: _deco('Name'))),
          gap(TextField(controller: contact, maxLength: 100, decoration: _deco('Contact person'))),
          gap(TextField(controller: phone, keyboardType: TextInputType.phone, maxLength: 30, decoration: _deco('Phone'))),
          gap(TextField(controller: email, keyboardType: TextInputType.emailAddress, maxLength: 100, decoration: _deco('Email'))),
          if (err != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(err!, style: const TextStyle(color: badColor))),
          SizedBox(height: 52, child: FilledButton(onPressed: busy ? null : save, child: Text(t('Save supplier')))),
        ]),
      );
}
