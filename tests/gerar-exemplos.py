"""Gera tests/exemplo-dieta-1.docx e .pdf a partir do .txt (sem bibliotecas externas).
Uso: python -X utf8 tests/gerar-exemplos.py"""
import pathlib, zipfile
from xml.sax.saxutils import escape

aqui = pathlib.Path(__file__).parent
linhas = (aqui / 'exemplo-dieta-1.txt').read_text(encoding='utf8').splitlines()

# DOCX mínimo: um parágrafo por linha
corpo = ''.join(f'<w:p><w:r><w:t xml:space="preserve">{escape(l)}</w:t></w:r></w:p>' for l in linhas)
doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
       '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
       f'<w:body>{corpo}</w:body></w:document>')
with zipfile.ZipFile(aqui / 'exemplo-dieta-1.docx', 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
               '<Default Extension="xml" ContentType="application/xml"/>'
               '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
               '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml', doc)

# PDF mínimo com texto real (Helvetica, WinAnsi para acentos), uma página
def pdf_str(s):
    s = s.replace('–', '-').replace('•', '-')
    return '(' + s.replace('\\', '\\\\').replace('(', '\\(').replace(')', '\\)') + ')'
stream = 'BT /F1 11 Tf 14 TL 50 800 Td ' + ' '.join(f'{pdf_str(l)} Tj T*' for l in linhas) + ' ET'
stream_b = stream.encode('cp1252')
objs = [
    b'<< /Type /Catalog /Pages 2 0 R >>',
    b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    b'<< /Length ' + str(len(stream_b)).encode() + b' >>\nstream\n' + stream_b + b'\nendstream',
]
out = bytearray(b'%PDF-1.4\n'); offs = []
for i, o in enumerate(objs, 1):
    offs.append(len(out)); out += f'{i} 0 obj\n'.encode() + o + b'\nendobj\n'
xref = len(out)
out += f'xref\n0 {len(objs)+1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010d} 00000 n \n'.encode() for o in offs)
out += f'trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
(aqui / 'exemplo-dieta-1.pdf').write_bytes(out)
print('ok')
