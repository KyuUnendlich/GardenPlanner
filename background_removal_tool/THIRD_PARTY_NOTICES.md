# Third-Party Notices (Background Removal)

Last reviewed: 2026-12-28.

GardenPlanner performs background removal locally on the user's machine using ONNX model weights. It does **not** download, use, or redistribute any training datasets (such as DIS5K). Model weights are third-party assets and retain their own licenses, independent of the `rembg` project that mirrors the ONNX files and independent of GardenPlanner's own code.

This document is an engineering summary for traceability, not legal advice.

## Summary

| In-app name (model ID) | ONNX file | Delivery | Weights license status | Commercial use of weights | Upstream source |
|---|---|---|---|---|---|
| Fast / default (`u2netp`) | `u2netp.onnx` | Bundled in installer (`models/u2netp.onnx`) | Apache-2.0 | Yes, permitted under Apache-2.0 | https://github.com/xuebinqin/U-2-Net |
| Balanced (`isnet`) | `isnet-general-use.onnx` | Downloaded on demand | Code is Apache-2.0; **weights license is not explicitly stated upstream** (released "for general use") | **Unconfirmed upstream** (see caveats below) | https://github.com/xuebinqin/DIS |
| High (`birefnet`) | `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx` | Downloaded on demand | MIT (code and weights; confirmed by author) | Yes, permitted under MIT | https://github.com/ZhengPeng7/BiRefNet |
| Max (`birefnet-general`) | `BiRefNet-general-epoch_244.onnx` | Downloaded on demand | MIT (code and weights; confirmed by author) | Yes, permitted under MIT | https://github.com/ZhengPeng7/BiRefNet |

## Distribution / download locations

- All non-bundled model downloads and the upstream copy of the bundled model come from `danielgatis/rembg` GitHub release `v0.0.0`:
  - Release page: https://github.com/danielgatis/rembg/releases/tag/v0.0.0
  - Session definitions (download URLs and MD5 checksums in rembg): https://github.com/danielgatis/rembg/tree/main/rembg/sessions
  - `rembg` code itself is MIT (`Copyright (c) 2020 Daniel Gatis`, https://github.com/danielgatis/rembg/blob/main/LICENSE.txt). GardenPlanner does not bundle or run `rembg` Python code — it only downloads pre-exported `.onnx` files from `rembg` release assets.
  - `rembg`'s README explicitly warns: **"Model weights carry their own licenses, independent of rembg's MIT license - check the linked source before using any model commercially."**
- GardenPlanner verifies SHA-256 of every model file after download (`background_removal_tool/src/models.rs`). SHA-256 values below were verified locally against the actual files.

## Model details

### 1. U2-NetP (`u2netp` — bundled default)

- File: `u2netp.onnx` (4,574,861 bytes)
- Download URL (registry source): https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
- SHA-256: `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` (verified against the bundled `background_removal_tool/models/u2netp.onnx`)
- MD5 (per `rembg` `u2netp.py`): `8e83ca70e441ab06c318d82300c84806`
- Upstream project: U^2-Net (Xuebin Qin, Zichen Zhang, Chenyang Huang, Mahmoud Dehghan, Osmar R. Zaiane, Martin Jagersand) — https://github.com/xuebinqin/U-2-Net
- Paper: "U2-Net: Going Deeper with Nested U-Structure for Salient Object Detection", Pattern Recognition 2020 — https://arxiv.org/abs/2005.09007
- License: Apache License 2.0 — https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE
- Commercial / use restrictions:
  - Permissive license: commercial use, modification, and redistribution are permitted, including patent grant (Apache-2.0 §2–§3).
  - Provided "AS IS", without warranties (§7–§8). No trademark rights granted except describing origin (§6).
- Attribution / redistribution requirements (Apache-2.0 §4):
  - Include a copy of the Apache-2.0 license text (full text reproduced below; this file is also bundled into the app installation directory).
  - Retain copyright, patent, trademark, and attribution notices.
  - GardenPlanner ships `u2netp.onnx` unmodified; if modified/re-exported in future, modified files must carry prominent notices stating the changes (§4(b)).
  - Upstream repository has no `NOTICE` file (§4(d) NOTICE-file requirement not triggered, checked 2026-12-28).
- Suggested attribution: `U^2-Net / U2-NetP — Copyright Xuebin Qin et al., licensed under Apache-2.0`.

### 2. IS-Net general use (`isnet` — Balanced, downloaded on demand)

- File: `isnet-general-use.onnx` (178,648,008 bytes)
- Download URL (registry source): https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
- SHA-256: `60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a` (verified against downloaded file; also matches public checksum references)
- MD5 (per `rembg` `dis_general_use.py`): `fc16ebd8b0c10d971d3513d564d01e29`
- Upstream project: DIS / IS-Net (Xuebin Qin, Hang Dai, Xiaobin Hu, Deng-Ping Fan, Ling Shao, Luc Van Gool) — https://github.com/xuebinqin/DIS
- Paper: "Highly Accurate Dichotomous Image Segmentation", ECCV 2022 — https://arxiv.org/abs/2203.03041
- License findings (important nuance):
  - Repository `LICENSE.md` is Apache-2.0: https://github.com/xuebinqin/DIS/blob/main/LICENSE.md
  - However, README §7 ("Term of Use") explicitly scopes that license: **"Our code and evaluation metric use Apache License 2.0."** — https://github.com/xuebinqin/DIS#7-term-of-use
  - The authors publish two checkpoints:
    - `isnet.pth` — explicitly described as **"for fair academic comparisons"** (not used by GardenPlanner; do not substitute it).
    - `isnet-general-use.pth` — described as **"for general use"** and released with "please feel free to try it ... on your own datasets", **without a separate license file or explicit license grant attached to the weight file**.
  - DIS5K dataset has separate, non-commercial terms (`DIS5K-Dataset-Terms-of-Use.pdf`: https://github.com/xuebinqin/DIS/blob/main/DIS5K-Dataset-Terms-of-Use.pdf): *"The Dataset is available for non-commercial use in research or educational purpose... Without permission from the original authors, commercial use of this dataset is prohibited even after copying, editing, processing or any operations of this database."* Those terms govern the **dataset**, not the `isnet-general-use` weight file directly, and GardenPlanner never uses or redistributes DIS5K images/annotations.
- Commercial / use restrictions:
  - **Weights license is not explicitly stated.** Downstream projects often label `isnet-general-use` as Apache-2.0, but upstream documentation licenses Apache-2.0 only for code/metric and labels the weights only "for general use".
  - As of 2026-12-28, upstream GitHub issues explicitly asking the authors to clarify the weight license and commercial use remain **open with no author response**:
    - https://github.com/xuebinqin/DIS/issues/150
    - https://github.com/xuebinqin/DIS/issues/151
  - Therefore: no explicit non-commercial clause exists on the `isnet-general-use` weight file itself, but an explicit permissive license grant for the weights cannot be confirmed from upstream text either. For strictly commercial products/distributions, obtain written confirmation from Xuebin Qin / the DIS authors, or prefer U2-NetP (Apache-2.0) and BiRefNet (MIT) which have clear weight licenses.
- Attribution / requirements:
  - Credit: `IS-Net (DIS) — Xuebin Qin, Hang Dai, Xiaobin Hu, Deng-Ping Fan, Ling Shao, and Luc Van Gool, "Highly Accurate Dichotomous Image Segmentation", ECCV 2022`.
  - If redistributing upstream code or code-derived components, include Apache-2.0 license text and retain notices. For the ONNX weights, keep this notice and source links accessible.

### 3. BiRefNet general lite (`birefnet` — High) and BiRefNet general (`birefnet-general` — Max)

Both checkpoints share the BiRefNet project license and attribution terms.

**BiRefNet general lite (`birefnet`)**
- File: `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx` (224,005,088 bytes, ~213.6 MiB)
- Download URL (registry source): https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx
- Official upstream ONNX release asset (identical file name and byte size 224,005,088): https://github.com/ZhengPeng7/BiRefNet/releases/download/v1/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx (release page: https://github.com/ZhengPeng7/BiRefNet/releases/tag/v1)
- SHA-256: `5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333` (verified against downloaded file)
- MD5 (per `rembg` `birefnet_general_lite.py`): `4fab47adc4ff364be1713e97b7e66334`

**BiRefNet general (`birefnet-general`, Max)**
- File: `BiRefNet-general-epoch_244.onnx` (972,666,916 bytes, ~927.6 MiB)
- Download URL (registry source): https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-epoch_244.onnx
- Official upstream ONNX release asset (identical file name and byte size 972,666,916): https://github.com/ZhengPeng7/BiRefNet/releases/download/v1/BiRefNet-general-epoch_244.onnx
- SHA-256: `58f621f00f5d756097615970a88a791584600dcf7c45b18a0a6267535a1ebd3c` (verified against downloaded file; independently corroborated by public mirrors)
- MD5 (per `rembg` `birefnet_general.py`): `7a35a0141cbbc80de11d9c9a28f52697`

**Shared license and attribution terms for both BiRefNet models**
- Upstream project: BiRefNet (Zheng Peng et al.) — https://github.com/ZhengPeng7/BiRefNet / model card https://huggingface.co/ZhengPeng7/BiRefNet
- Paper: "Bilateral Reference for High-Resolution Dichotomous Image Segmentation" (CAAI AIR 2024) — https://arxiv.org/abs/2401.03407
- License: MIT — https://github.com/ZhengPeng7/BiRefNet/blob/main/LICENSE (`Copyright (c) 2024 ZhengPeng`)
- Explicit confirmation that **weights** are MIT and commercial use is allowed:
  - README section "Commercial use of the released weights": *"Short answer: yes, the released weights may be used commercially, provided you comply with the MIT License."* — https://github.com/ZhengPeng7/BiRefNet#commercial-use-of-the-released-weights
  - Author comment on issue #316 ("All the codes and weights are under the MIT license"): https://github.com/ZhengPeng7/BiRefNet/issues/316
  - Author comment on Hugging Face discussion #23: https://huggingface.co/ZhengPeng7/BiRefNet/discussions/23
- Commercial / use restrictions:
  - Commercial use, modification, and redistribution (including in closed-source apps) are permitted under MIT.
  - Author states that non-commercial training dataset terms do not extend to users of the released weights (weights store learned parameters, not dataset copies), and explicitly notes this is the author's assessment, not legal advice. Training datasets themselves (including DIS5K) must not be used directly for commercial training/fine-tuning without permission — GardenPlanner only runs inference.
  - Provided "AS IS" without warranty (MIT).
- Attribution / redistribution requirements:
  - Include the copyright notice `Copyright (c) 2024 ZhengPeng` and the MIT license text (both below) in all copies or substantial portions of the Software/weights that are redistributed (MIT). GardenPlanner bundles this notices file into the installation directory so this text accompanies distributions.
  - Suggested attribution: `BiRefNet — Copyright (c) 2024 ZhengPeng, MIT License, https://github.com/ZhengPeng7/BiRefNet`.
- Backbone note: BiRefNet uses Swin Transformer backbones (MIT, `Copyright (c) Microsoft Corporation.`, https://github.com/microsoft/Swin-Transformer/blob/main/LICENSE). Pretrained backbone initialization used ImageNet during upstream training; the BiRefNet author notes ImageNet's non-commercial terms in public discussions, while explicitly stating BiRefNet weights are MIT.

## Runtime and libraries

- ONNX Runtime (`microsoft/onnxruntime`, MIT, `Copyright (c) Microsoft Corporation`): https://github.com/microsoft/onnxruntime/blob/main/LICENSE. ONNX Runtime native binaries are fetched via the Rust `ort` crate (`download-binaries`) and shipped alongside the Windows app; its copyright notice and MIT license text are included below.
- Rust and npm dependencies remain under their respective upstream licenses (see `Cargo.lock` and `package-lock.json` metadata).
- Models intentionally avoided: non-commercial or commercial-agreement-weighted models such as BRIA RMBG variants (which `rembg`'s README notes require a paid agreement for commercial use).

## License texts

### MIT License

Copyright lines for MIT-licensed third-party components covered here:
- `Copyright (c) 2024 ZhengPeng` (BiRefNet weights and code)
- `Copyright (c) Microsoft Corporation` (ONNX Runtime binaries)
- `Copyright (c) Microsoft Corporation.` (Swin Transformer, if distributed)
- `Copyright (c) 2020 Daniel Gatis` (`rembg` tooling/session scripts, if referenced or redistributed)

```text
MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache License 2.0 (for U^2-Net / U2-NetP)

Copyright Xuebin Qin et al. (U^2-Net project).

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner to grant the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```
