# Perfil Tijuana

- Abrir `index.html` o desplegar el contenido completo en GitHub Pages.
- Usuario: `tijuana`. La contraseña inicial se entrega por separado.
- Catálogo: 378 medicamentos y 137 servicios/insumos, tomado de las columnas `PRECIO BOLSILLO TIJUANA` del Excel (únicamente registros con código y descripción). Las tarifas se redondean a centavos y se preservan los códigos, incluso cuando son repetidos.
- Solo pago de bolsillo: el Excel no contiene tarifas de aseguradora para Tijuana. Se mantiene el tratamiento de IVA y descuentos que ya existía en el cotizador.
- La sede queda fijada a Tijuana. No se agregó un domicilio ni teléfono porque no se suministraron.
- Los borradores de Tijuana se guardan en una clave local distinta de los perfiles generales. Los demás perfiles conservan su catálogo.
- El inicio de sesión mantiene el mecanismo original de usuarios en JavaScript. No ofrece seguridad efectiva de servidor ni confidencialidad de catálogos, por lo que para un despliegue protegido se requiere autenticación de servidor y reglas de autorización de datos.
