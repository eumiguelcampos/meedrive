# Monta o APK do meeDrive sem Gradle. Saída: build\meedrive.apk
# Ferramentas: ajuste $env:ANDROID_BT (build-tools) e $env:ANDROID_JAR se estiverem em outro lugar.
# A chave de assinatura fica FORA do repositório: ..\chave\ (criada na primeira vez). Guarde-a: sem ela não há atualização.
param([string]$Versao = '0.1.10', [int]$Codigo = 11)
$ErrorActionPreference = 'Stop'
$raiz = $PSScriptRoot
$bt = if ($env:ANDROID_BT) { $env:ANDROID_BT } else { 'C:\Pojetos IA\04-TV-Dispositivos\TV\android-tools\build-tools\android-14' }
$jar = if ($env:ANDROID_JAR) { $env:ANDROID_JAR } else { 'C:\Pojetos IA\04-TV-Dispositivos\TV\android-tools\platform\android-13\android.jar' }
$out = Join-Path $raiz ('build\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force $out, "$out\classes", "$out\dex" | Out-Null

& "$bt\aapt2.exe" compile --dir "$raiz\res" -o "$out\res.zip"
if ($LASTEXITCODE) { throw 'aapt2 compile falhou' }
& "$bt\aapt2.exe" link "$out\res.zip" -o "$out\base.apk" -I $jar --manifest "$raiz\AndroidManifest.xml" -A "$raiz\web" `
    --min-sdk-version 26 --target-sdk-version 33 --version-code $Codigo --version-name $Versao
if ($LASTEXITCODE) { throw 'aapt2 link falhou' }
$fontes = Get-ChildItem "$raiz\src" -Recurse -Filter *.java | ForEach-Object FullName
& javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -bootclasspath "$jar;$bt\core-lambda-stubs.jar" -d "$out\classes" $fontes
if ($LASTEXITCODE) { throw 'javac falhou' }
$classes = Get-ChildItem "$out\classes" -Recurse -Filter *.class | ForEach-Object FullName
& java -cp "$bt\lib\d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib $jar --output "$out\dex" $classes
if ($LASTEXITCODE) { throw 'd8 falhou' }
& python -I "$raiz\corrigir_zip.py" "$out\base.apk" "$out\sem-dex.apk"   # aapt2 no Windows grava lib\ com barra invertida
if ($LASTEXITCODE) { throw 'ajuste do zip falhou' }
Push-Location "$out\dex"; & jar uf "$out\sem-dex.apk" classes.dex; Pop-Location
& "$bt\zipalign.exe" -f -p 4 "$out\sem-dex.apk" "$out\alinhado.apk"
if ($LASTEXITCODE) { throw 'zipalign falhou' }

$chave = Join-Path $raiz '..\chave'
if (-not (Test-Path "$chave\meedrive.jks")) {
    New-Item -ItemType Directory -Force $chave | Out-Null
    $senha = [guid]::NewGuid().ToString('N')
    Set-Content "$chave\senha.txt" $senha -Encoding ascii -NoNewline
    & keytool -genkeypair -keystore "$chave\meedrive.jks" -storepass $senha -keypass $senha -alias mee -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=meeDrive'
}
& java -jar "$bt\lib\apksigner.jar" sign --ks "$chave\meedrive.jks" --ks-pass "file:$chave\senha.txt" --out "$out\meedrive.apk" "$out\alinhado.apk"
if ($LASTEXITCODE) { throw 'apksigner falhou' }
Copy-Item "$out\meedrive.apk" (Join-Path $raiz 'build\meedrive.apk') -Force
Write-Host "APK: $raiz\build\meedrive.apk ($Versao)"
